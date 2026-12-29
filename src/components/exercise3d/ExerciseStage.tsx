// The card that opens an exercise's info page: what it looks like, the worked muscles as the legend of the
// drawing, and its facts in a row of columns. It draws the 3D animation where Forge ships one, otherwise (or when that
// cannot be drawn) the front and back figures. A still picture of the opening frame shows at once, and the animation
// goes on from it when it is ready.
import { useIsFocused } from '@react-navigation/native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Image, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';

import { exercise3dClips, exercise3dStills, type Exercise3d } from '../../data/exercise3d';
import type { ExerciseCatalogItem } from '../../data/exerciseCatalog';
import { readExercise3d } from '../../data/readExercise3d';
import { normaliseMuscle } from '../../domain/dashboard/widgetMetrics';
import { useT } from '../../state/LanguageContext';
import { useForgeReducedMotion } from '../../theme/motion';
import { scaleUI } from '../../theme/scale';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { typeScale } from '../../theme/tokens';
import { useThemedStyles } from '../../theme/useThemedStyles';
import type { ForgeTheme, IconName } from '../../types';
import { HEATMAP_ACCENT, MuscleMap, isMappedMuscle } from '../anatomy/MuscleMap';
import { ForgeCard, ForgeText as Text, HeaderAction, Icon } from '../ui';
import ExerciseCanvas from './ExerciseCanvas';
import { ASPECT, SECONDARY } from './player/view';

/** A fact of the exercise. Only the value shows; screen readers hear its label too. */
export type StageFact = { id: string; label: string; value: string };

/** The accent in the step of `muscleHeatColors` that the figures give a secondary muscle. */
const FIGURE_SECONDARY = 0.72;
const DOT = scaleUI(10);
/** A lost web view starts again this often on a page. After the next loss the figures take its place. */
const MOST_RESTARTS = 3;

export function ExerciseStage({
  detail,
  name,
  facts,
  muscles,
  active = true,
}: {
  detail: ExerciseCatalogItem;
  name: string;
  /** False while another tab covers the card: it stays as it is, but still. */
  active?: boolean;
  facts: (StageFact & { icon: IconName })[];
  muscles: { primary: StageFact; secondary: StageFact };
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const reducedMotion = useForgeReducedMotion();
  const focused = useIsFocused();
  const [chosen, setPlaying] = useState<boolean | null>(null);
  const playing = chosen ?? !reducedMotion;
  // Of which exercise, because the page may be made ready before the user chooses one (see ExerciseBrowserScreen).
  const [result, setResult] = useState<{ id: string; state: 'ready' | 'failed' } | null>(null);
  const state = result?.id === detail.id ? result.state : 'loading';
  // The canvas in use, by number. `lost` when it is gone: the system can end a web view to free memory, and what fails
  // on a page that is not shown yet may work once it is.
  const [canvas, setCanvas] = useState({ number: 0, lost: false });
  const lose = () => {
    setResult(null);
    setCanvas(({ number }) => ({ number, lost: true }));
  };
  useEffect(() => {
    if (!canvas.lost || !focused) return undefined;
    const start = () => setCanvas(({ number }) => ({ number: number + 1, lost: false }));
    if (AppState.currentState !== 'background') {
      start();
      return undefined;
    }
    const subscription = AppState.addEventListener('change', (next) => next === 'active' && start());
    return () => subscription.remove();
  }, [canvas.lost, focused]);
  const heat: Record<string, number> = {};
  for (const muscle of detail.secondaryMuscles) heat[normaliseMuscle(muscle)] = SECONDARY;
  heat[normaliseMuscle(detail.primaryMuscle)] = 1;
  const shown = facts.filter(({ value }) => value.trim());
  const shares = columnShares(shown.map(({ value }) => value));
  const animation =
    state === 'failed' || canvas.number > MOST_RESTARTS ? undefined : exercise3dClips[detail.id];
  return (
    <ForgeCard testID="exercise-stage" style={styles.stage}>
      {animation ? (
        <Animation
          animation={animation}
          heat={heat}
          id={detail.id}
          name={name}
          canvas={canvas}
          // It waits on the frame of the still picture until it has taken its place.
          playing={playing && focused && active && state === 'ready'}
          ready={state === 'ready'}
          onReady={(id) => setResult({ id, state: 'ready' })}
          onFail={(id) => (focused ? setResult({ id, state: 'failed' }) : lose())}
          onLost={lose}
        />
      ) : (
        <Figures heat={heat} />
      )}
      <View style={styles.legend}>
        <View testID="exercise-legend" style={styles.muscles}>
          <View style={styles.muscle}>
            <View
              style={[styles.dot, { marginTop: (typeScale.sectionTitle.lineHeight - DOT) / 2 }]}
            />
            <Fact fact={muscles.primary} style={styles.primary} />
          </View>
          {muscles.secondary.value ? (
            <View style={styles.muscle}>
              <View
                style={[
                  styles.dot,
                  {
                    marginTop: (typeScale.body.lineHeight - DOT) / 2,
                    opacity: animation ? SECONDARY : FIGURE_SECONDARY,
                  },
                ]}
              />
              <Fact fact={muscles.secondary} style={styles.secondary} />
            </View>
          ) : null}
        </View>
        {animation ? (
          <HeaderAction
            icon={playing ? 'pause' : 'play'}
            iconOnly
            accessibilityLabel={t(playing ? 'exercises.pauseAnimation' : 'exercises.playAnimation')}
            onPress={() => setPlaying(!playing)}
          />
        ) : null}
      </View>
      <View style={styles.facts}>
        {shown.map((fact, index) => (
          <View
            key={fact.id}
            style={[styles.fact, { flexGrow: shares[index] }, index > 0 && styles.nextFact]}
          >
            <Icon name={fact.icon} size={scaleUI(22)} color={theme.textSecondary} />
            <Fact fact={fact} style={styles.factValue} />
          </View>
        ))}
      </View>
    </ForgeCard>
  );
}

/** About how many characters the columns hold together on one line, on the narrowest supported phone. */
const LINE = 38;

/**
 * Columns are equal until a text needs more room. Each gets at least the room of its longest word, so
 * text wraps between words and never inside one; then, shortest first, every value that the line still
 * holds stays whole.
 */
function columnShares(values: string[]): number[] {
  const share = (length: number) => Math.max(8, length);
  const shares = values.map((value) => share(Math.max(...value.split(/\s+/).map((word) => word.length))));
  let spare = LINE - shares.reduce((sum, size) => sum + size, 0);
  const extra = values.map((value, index) => [share(value.length) - shares[index], index]).sort((a, b) => a[0] - b[0]);
  for (const [size, index] of extra) {
    if (size > spare) break;
    shares[index] += size;
    spare -= size;
  }
  return shares;
}

function Fact({
  fact: { id, label, value },
  style,
}: {
  fact: StageFact;
  style: StyleProp<TextStyle>;
}) {
  return (
    <Text testID={`exercise-fact-${id}`} accessibilityLabel={`${label}: ${value}`} style={style}>
      {value}
    </Text>
  );
}

function Animation({
  animation,
  heat,
  id,
  name,
  canvas,
  playing,
  ready,
  onReady,
  onFail,
  onLost,
}: {
  animation: Exercise3d;
  heat: Record<string, number>;
  id: string;
  name: string;
  canvas: { number: number; lost: boolean };
  playing: boolean;
  ready: boolean;
  onReady: (id: string) => void;
  onFail: (id: string) => void;
  onLost: () => void;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const [turned, setTurned] = useState(false);
  // Reading starts here, before the web view of the canvas is up.
  const files = useMemo(() => {
    const read = readExercise3d(animation);
    // The canvas reports a failure when it asks for them.
    read.catch(() => undefined);
    return read;
  }, [animation, canvas.number]);
  const still = exercise3dStills[id];
  return (
    <View testID="exercise-animation">
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={t('exercises.animationOf', { name })}
        style={styles.picture}
      >
        {still ? (
          // By exercise, because Android shows the last picture until the next one is read.
          <Image key={id} source={still()} resizeMode="contain" fadeDuration={0} style={styles.still} />
        ) : null}
        <View testID="exercise-canvas" style={[styles.canvas, !ready && styles.hidden]}>
          {canvas.lost ? null : (
            <ExerciseCanvas
              key={canvas.number}
              id={id}
              exercise={{ clip: animation.clip, muscles: animation.muscles, view: animation.view }}
              strengths={animation.muscles.map((muscle) => heat[muscle] ?? 0)}
              accent={HEATMAP_ACCENT}
              background={theme.surface}
              playing={playing}
              readFiles={() => files}
              onReady={async (shown) => onReady(shown)}
              onTurn={async () => setTurned(true)}
              onFail={async (failed, reason) => {
                console.warn(`Exercise animation: ${reason}`);
                onFail(failed);
              }}
              dom={{
                scrollEnabled: false,
                style: styles.canvas,
                onContentProcessDidTerminate: onLost,
                onRenderProcessGone: onLost,
              }}
            />
          )}
        </View>
      </View>
      <Text style={[styles.hint, (turned || !ready) && styles.hidden]}>
        {t('exercises.dragToTurn')}
      </Text>
    </View>
  );
}

function Figures({ heat }: { heat: Record<string, number> }) {
  const styles = useThemedStyles(createStyles);
  if (!Object.keys(heat).some(isMappedMuscle)) return null;
  return (
    <View testID="exercise-muscle-figures" style={styles.figures}>
      {(['front', 'back'] as const).map((side) => (
        <View key={side} style={styles.figure}>
          <MuscleMap heat={heat} side={side} color={HEATMAP_ACCENT} height={scaleUI(240)} />
        </View>
      ))}
    </View>
  );
}

const createStyles = (theme: ForgeTheme) =>
  StyleSheet.create({
    stage: { overflow: 'hidden' },
    facts: {
      flexDirection: 'row',
      marginHorizontal: scaleUI(16),
      paddingVertical: scaleUI(14),
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: theme.divider,
    },
    fact: {
      flexBasis: 0,
      minWidth: 0,
      alignItems: 'center',
      gap: scaleUI(4),
      paddingHorizontal: scaleUI(4),
    },
    nextFact: { borderLeftWidth: StyleSheet.hairlineWidth, borderColor: theme.divider },
    factValue: { textAlign: 'center', ...typeScale.supporting, color: theme.textPrimary },
    // The height stops growing on wide screens; the scene goes on at the sides there.
    picture: { width: '100%', aspectRatio: ASPECT, maxHeight: scaleUI(380) },
    still: { position: 'absolute', width: '100%', height: '100%' },
    canvas: { flex: 1 },
    hidden: { opacity: 0 },
    // Over a top corner, which most drawings leave empty, so that the legend stays close to the drawing.
    hint: {
      position: 'absolute',
      top: scaleUI(12),
      left: scaleUI(12),
      paddingHorizontal: scaleUI(4),
      borderRadius: scaleUI(9),
      backgroundColor: theme.surface,
      pointerEvents: 'none',
      ...typeScale.label,
      color: theme.textSecondary,
    },
    figures: { flexDirection: 'row', paddingTop: scaleUI(16) },
    figure: { flex: 1 },
    legend: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleUI(12),
      paddingHorizontal: scaleUI(16),
      paddingTop: scaleUI(4),
      paddingBottom: scaleUI(12),
    },
    muscles: { flex: 1, gap: scaleUI(4) },
    muscle: { flexDirection: 'row', gap: scaleUI(10) },
    dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: HEATMAP_ACCENT },
    primary: { flex: 1, ...typeScale.sectionTitle, color: theme.textPrimary },
    secondary: { flex: 1, ...typeScale.body, color: theme.textSecondary },
  });

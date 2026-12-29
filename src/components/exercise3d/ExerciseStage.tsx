// The card that opens an exercise's info page: what it looks like, the worked muscles as the legend of the
// drawing, and its facts in a row of columns. It draws the 3D animation where Forge ships one, otherwise (or when that
// cannot be drawn) the front and back figures. A still picture of the opening frame shows at once, and the animation
// goes on from it when it is ready.
import { useIsFocused } from '@react-navigation/native';
import React, { useState } from 'react';
import { Image, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';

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

export function ExerciseStage({
  detail,
  name,
  facts,
  muscles,
}: {
  detail: ExerciseCatalogItem;
  name: string;
  facts: (StageFact & { icon: IconName })[];
  muscles: { primary: StageFact; secondary: StageFact };
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const reducedMotion = useForgeReducedMotion();
  const [playing, setPlaying] = useState(!reducedMotion);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const heat: Record<string, number> = {};
  for (const muscle of detail.secondaryMuscles) heat[normaliseMuscle(muscle)] = SECONDARY;
  heat[normaliseMuscle(detail.primaryMuscle)] = 1;
  const shown = facts.filter(({ value }) => value.trim());
  const shares = columnShares(shown.map(({ value }) => value));
  const animation = state === 'failed' ? undefined : exercise3dClips[detail.id];
  return (
    <ForgeCard testID="exercise-stage" style={styles.stage}>
      {animation ? (
        <Animation
          animation={animation}
          heat={heat}
          id={detail.id}
          name={name}
          playing={playing}
          ready={state === 'ready'}
          onReady={() => setState('ready')}
          onFail={() => setState('failed')}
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
 * Columns are equal until a text needs more room. When every value can stay on one line, each gets the
 * room of its text; otherwise of its longest word, so text wraps between words and never inside one.
 */
function columnShares(values: string[]): number[] {
  const share = (length: number) => Math.max(8, length);
  const whole = values.map((value) => share(value.length));
  if (whole.reduce((sum, size) => sum + size, 0) <= LINE) return whole;
  return values.map((value) => share(Math.max(...value.split(/\s+/).map((word) => word.length))));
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
  playing,
  ready,
  onReady,
  onFail,
}: {
  animation: Exercise3d;
  heat: Record<string, number>;
  id: string;
  name: string;
  playing: boolean;
  ready: boolean;
  onReady: () => void;
  onFail: () => void;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const focused = useIsFocused();
  const [turned, setTurned] = useState(false);
  // Reading starts here, before the web view of the canvas is up.
  const [files] = useState(() => {
    const read = readExercise3d(animation);
    // The canvas reports a failure when it asks for them.
    read.catch(() => undefined);
    return read;
  });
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
          <Image source={still()} resizeMode="contain" fadeDuration={0} style={styles.still} />
        ) : null}
        <View testID="exercise-canvas" style={[styles.canvas, !ready && styles.hidden]}>
          <ExerciseCanvas
            exercise={{ clip: animation.clip, muscles: animation.muscles, view: animation.view }}
            strengths={animation.muscles.map((muscle) => heat[muscle] ?? 0)}
            accent={HEATMAP_ACCENT}
            background={theme.surface}
            // It waits on the frame of the still picture until it has taken its place.
            playing={playing && focused && ready}
            readFiles={() => files}
            onReady={async () => onReady()}
            onTurn={async () => setTurned(true)}
            onFail={async (reason) => {
              console.warn(`Exercise animation: ${reason}`);
              onFail();
            }}
            dom={{ scrollEnabled: false, style: styles.canvas }}
          />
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
    hint: { textAlign: 'center', ...typeScale.label, color: theme.textSecondary },
    figures: { flexDirection: 'row', paddingTop: scaleUI(16) },
    figure: { flex: 1 },
    legend: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleUI(12),
      padding: scaleUI(16),
      paddingTop: scaleUI(12),
    },
    muscles: { flex: 1, gap: scaleUI(4) },
    muscle: { flexDirection: 'row', gap: scaleUI(10) },
    dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: HEATMAP_ACCENT },
    primary: { flex: 1, ...typeScale.sectionTitle, color: theme.textPrimary },
    secondary: { flex: 1, ...typeScale.body, color: theme.textSecondary },
  });

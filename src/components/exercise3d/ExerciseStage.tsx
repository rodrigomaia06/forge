// The card that opens an exercise's info page: what it looks like, the worked muscles as the legend of the
// drawing, and its facts in a row of columns. It draws the 3D animation where Forge ships one, otherwise (or when that
// cannot be drawn) the front and back figures.
import { useIsFocused } from '@react-navigation/native';
import React, { useState } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';

import { exercise3dClips, type Exercise3d } from '../../data/exercise3d';
import type { ExerciseCatalogItem } from '../../data/exerciseCatalog';
import { readExercise3dFile } from '../../data/readExercise3dFile';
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

/** A fact of the exercise. Only the value shows; screen readers hear its label too. */
export type StageFact = { id: string; label: string; value: string };

/** How much a secondary muscle takes the accent on the 3D body, and its heat on the figures. */
const SECONDARY = 0.5;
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
          name={name}
          playing={playing}
          ready={state === 'ready'}
          onReady={() => setState('ready')}
          onFail={() => setState('failed')}
          onToggle={() => setPlaying(!playing)}
        />
      ) : (
        <Figures heat={heat} />
      )}
      <View style={styles.legend}>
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
  name,
  playing,
  ready,
  onReady,
  onFail,
  onToggle,
}: {
  animation: Exercise3d;
  heat: Record<string, number>;
  name: string;
  playing: boolean;
  ready: boolean;
  onReady: () => void;
  onFail: () => void;
  onToggle: () => void;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const focused = useIsFocused();
  const [turned, setTurned] = useState(false);
  return (
    <View testID="exercise-animation" style={styles.animation}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={t('exercises.animationOf', { name })}
        style={[styles.canvas, !ready && styles.hidden]}
      >
        <ExerciseCanvas
          clip={animation.clip}
          strengths={animation.muscles.map((muscle) => heat[muscle] ?? 0)}
          accent={HEATMAP_ACCENT}
          background={theme.surface}
          playing={playing && focused}
          readFile={readExercise3dFile}
          onReady={async () => onReady()}
          onTurn={async () => setTurned(true)}
          onFail={async (reason) => {
            console.warn(`Exercise animation: ${reason}`);
            onFail();
          }}
          dom={{ scrollEnabled: false, style: styles.canvas }}
        />
      </View>
      {ready ? (
        <>
          <Text style={[styles.hint, turned && styles.hidden]}>{t('exercises.dragToTurn')}</Text>
          <View style={styles.control}>
            <HeaderAction
              icon={playing ? 'pause' : 'play'}
              iconOnly
              accessibilityLabel={t(
                playing ? 'exercises.pauseAnimation' : 'exercises.playAnimation',
              )}
              onPress={onToggle}
            />
          </View>
        </>
      ) : null}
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
    animation: { height: scaleUI(300), marginTop: scaleUI(8) },
    canvas: { flex: 1 },
    hidden: { opacity: 0 },
    hint: { textAlign: 'center', ...typeScale.label, color: theme.textSecondary },
    figures: { flexDirection: 'row', paddingTop: scaleUI(16) },
    figure: { flex: 1 },
    control: { position: 'absolute', right: scaleUI(12), bottom: 0 },
    legend: { gap: scaleUI(4), padding: scaleUI(16) },
    muscle: { flexDirection: 'row', gap: scaleUI(10) },
    dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: HEATMAP_ACCENT },
    primary: { flex: 1, ...typeScale.sectionTitle, color: theme.textPrimary },
    secondary: { flex: 1, ...typeScale.body, color: theme.textSecondary },
  });

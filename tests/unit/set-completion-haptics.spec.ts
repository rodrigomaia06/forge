import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

// Haptics are silent on web, so this runs the real wiring from the set check to the rest timer
// with everything native stubbed, and counts the calls.
const stub: any = new Proxy(function () {}, {
  get: (_target, key) => (key === Symbol.toPrimitive ? () => '' : key === '__esModule' ? true : stub),
  apply: () => stub,
});

function load(path: string, mocks: Record<string, unknown>) {
  const exports: any = {};
  runInNewContext(
    ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
    }).outputText,
    { exports, require: (name: string) => mocks[name] ?? stub, requestAnimationFrame: () => 0 },
  );
  return exports;
}

const react = {
  createElement: (type: unknown, props: any, ...children: unknown[]) => ({ type, props: { ...props, children } }),
  memo: (component: unknown) => component,
  useCallback: (fn: unknown) => fn,
  useMemo: (fn: () => unknown) => fn(),
  useRef: (current: unknown) => ({ current }),
  useState: (value: unknown) => [typeof value === 'function' ? value() : value, () => undefined],
  useEffect: () => undefined,
};

/** Every element of the rendered tree, without rendering the child components. */
function find(node: any, match: (node: any) => boolean): any {
  if (!node || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = find(child, match);
      if (found) return found;
    }
    return undefined;
  }
  return match(node) ? node : find(node.props?.children, match);
}

const unticked = { id: 'set', weight: '60', reps: '8', completed: false };
const exercise = { id: 'exercise', name: 'Bench', trackingType: 'weight-reps', sets: [unticked] };

function wire() {
  const haptics: string[] = [];
  const started: number[] = [];
  const feedback = Object.fromEntries(
    ['light', 'medium', 'selection', 'error', 'success'].map((kind) => [`${kind}Haptic`, () => haptics.push(kind)]),
  );
  const theme = { useForgeTheme: () => ({}) };
  const styles = { useThemedStyles: () => ({}) };
  const preferences = {
    showRestTimer: true, defaultRestSeconds: 90, defaultUnilateralRestSeconds: 30,
    exerciseRestSeconds: {}, exerciseUnilateralRestSeconds: {}, exerciseLeadSide: {}, units: 'metric',
  };
  const settings = { useSettings: () => ({ preferences }) };
  const Section = 'ExerciseSection';

  const screen = load('src/screens/ActiveWorkoutScreen.tsx', {
    react,
    '../theme/ThemeProvider': theme,
    '../theme/useThemedStyles': styles,
    '../state/SettingsContext': settings,
    '../state/RestTimerContext': {
      useRestTimer: () => ({ start: (seconds: number) => started.push(seconds), noteActivity: () => undefined }),
    },
    '../state/WorkoutContext': {
      useActiveWorkout: () => ({ id: 'live', name: 'Live', startedAt: 0, exercises: [exercise] }),
      useWorkouts: () => ({ ready: true, updateActiveWorkout: () => undefined, completedWorkouts: [] }),
    },
    '../state/ExerciseCatalogContext': { useExerciseCatalog: () => ({ exercises: [] }) },
    '../domain/rest/exerciseRest': { exerciseRestSeconds: () => 90 },
    './activeWorkout/activeWorkoutFeedback': feedback,
  });
  const list = find(screen.ActiveWorkoutScreen({ navigation: stub, route: {} }), (node) => Boolean(node.props?.onSetCompleted));

  const section = load('src/screens/activeWorkout/ExerciseSection.tsx', {
    react,
    '../../theme/ThemeProvider': theme,
    '../../theme/useThemedStyles': styles,
    '../../state/SettingsContext': settings,
    '../../state/WorkoutContext': { useWorkouts: () => ({ completedWorkouts: [] }) },
    './useSetRowLayout': { useSetRowLayout: () => ({ stacked: false, widths: [], probe: null }) },
    './SwipeableSetRow': { SwipeableSetRow: Section },
    './activeWorkoutFeedback': feedback,
  });
  const row = find(
    section.ExerciseSection({
      exercise, index: 0, toggleSet: () => undefined, updateSet: () => undefined, deleteRevealed: false,
      onSetCompleted: list.props.onSetCompleted, onSetSideCompleted: list.props.onSetSideCompleted,
    }),
    (node) => node.type === Section,
  );
  return { haptics, started, row };
}

test('completing a set that starts the rest gives one haptic', () => {
  const { haptics, started, row } = wire();
  row.props.onToggle();
  expect(started).toEqual([90]);
  expect(haptics).toEqual(['light']);
});

test('each side of a unilateral set gives one haptic and starts its rest', () => {
  const first = wire();
  first.row.props.onSetSides({ left: true, right: false });
  expect(first.started).toEqual([30]);
  expect(first.haptics).toEqual(['light']);

  const second = wire();
  second.row.props.onSetSides({ left: true, right: true });
  expect(second.started).toEqual([90]);
  expect(second.haptics).toEqual(['light']);
});

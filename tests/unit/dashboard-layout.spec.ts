import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import type * as DashboardLayout from '../../src/state/dashboardLayout';

// Load the pure layout helpers without the SQLite-backed persistence imports,
// which cannot run under Node.
function loadDashboardLayout(): typeof DashboardLayout {
  const mocks: Record<string, unknown> = {
    react: {},
    '../data/appStateRepository': {},
    '../data/persistenceLifecycle': {},
  };
  const exports: any = {};
  const source = ts.transpileModule(readFileSync('src/state/dashboardLayout.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(source, {
    exports,
    require: (name: string) => {
      if (!(name in mocks)) throw new Error(`Unmocked import ${name}`);
      return mocks[name];
    },
  });
  return exports;
}
const { DASHBOARD_TILE_ORDER, defaultDashboardLayout, reconcileLayout } = loadDashboardLayout();

test('default layout shows Suggested workout, Calendar, Streak and Consistency, then every other tile hidden', () => {
  const layout = defaultDashboardLayout();
  expect(layout.slice(0, 4)).toEqual([
    { id: 'start', kind: 'start', visible: true },
    { id: 'calendar', kind: 'calendar', visible: true },
    { id: 'streak', kind: 'streak', visible: true },
    { id: 'consistency', kind: 'consistency', visible: true },
  ]);
  const rest = layout.slice(4);
  expect(rest.every((tile) => !tile.visible)).toBe(true);
  expect(rest.map((tile) => tile.kind)).toEqual(DASHBOARD_TILE_ORDER.filter((kind) => !['start', 'streak', 'consistency'].includes(kind)));
  // A saved layout still wins over the default (existing users are unaffected).
  expect(reconcileLayout([{ kind: 'week', visible: true }]).filter((tile) => tile.visible).map((tile) => tile.kind)).toEqual(['week']);
});

test('reconcile keeps saved order, visibility and titles', () => {
  const saved = [
    { kind: 'week', visible: true, title: 'My week' },
    { kind: 'start', visible: false },
  ];
  const layout = reconcileLayout(saved);
  expect(layout[0]).toEqual({ id: 'week', kind: 'week', visible: true, title: 'My week', settings: undefined });
  expect(layout[1]).toEqual({ id: 'start', kind: 'start', visible: false, title: undefined, settings: undefined });
  // Tiles missing from the saved layout are appended hidden (opt-in).
  expect(layout.slice(2).every((tile) => !tile.visible)).toBe(true);
  expect(new Set(layout.map((tile) => tile.kind))).toEqual(new Set(DASHBOARD_TILE_ORDER));
});

test('reconcile drops unknown kinds and duplicates, and blank titles', () => {
  const saved = [
    { kind: 'week', visible: true, title: '   ' },
    { kind: 'week', visible: false },
    { kind: 'ghost-tile', visible: true },
  ];
  const layout = reconcileLayout(saved);
  const weekEntries = layout.filter((tile) => tile.kind === 'week');
  expect(weekEntries).toHaveLength(1);
  expect(weekEntries[0].title).toBeUndefined();
  expect(layout.some((tile) => tile.kind === ('ghost-tile' as never))).toBe(false);
  expect(layout).toHaveLength(DASHBOARD_TILE_ORDER.length);
});

test('reconcile keeps valid measurement tiles and drops malformed ones', () => {
  const saved = [
    { id: 'measurement:bw', kind: 'measurement', visible: true, title: 'Bodyweight', settings: { measurementId: 'bw', windowDays: 90 } },
    { id: 'measurement:broken', kind: 'measurement', visible: true }, // no settings.measurementId → dropped
    { id: 'not-prefixed', kind: 'measurement', visible: true, settings: { measurementId: 'x' } }, // bad id → dropped
  ];
  const layout = reconcileLayout(saved);
  const measurements = layout.filter((tile) => tile.kind === 'measurement');
  expect(measurements).toHaveLength(1);
  expect(measurements[0].id).toBe('measurement:bw');
  expect(measurements[0].settings?.measurementId).toBe('bw');
  // Built-ins are still all present alongside the measurement tile.
  expect(new Set(layout.filter((t) => t.kind !== 'measurement').map((t) => t.kind))).toEqual(new Set(DASHBOARD_TILE_ORDER));
});

test('reconcile keeps the combined measurements singleton but never auto-appends it', () => {
  // Not present in a saved layout → not added.
  const withoutIt = reconcileLayout([{ id: 'week', kind: 'week', visible: true }]);
  expect(withoutIt.some((t) => t.kind === 'measurements')).toBe(false);
  // Present → kept, keyed by its kind.
  const withIt = reconcileLayout([
    { id: 'measurements', kind: 'measurements', visible: true, settings: { windowDays: 90, measurementIds: ['bw'] } },
  ]);
  const combined = withIt.filter((t) => t.kind === 'measurements');
  expect(combined).toHaveLength(1);
  expect(combined[0].id).toBe('measurements');
  expect(combined[0].settings?.measurementIds).toEqual(['bw']);
});

test('reconcile falls back to defaults for non-array input', () => {
  expect(reconcileLayout(null).map((tile) => tile.kind)).toEqual(DASHBOARD_TILE_ORDER);
  expect(reconcileLayout(undefined).every((tile) => !tile.visible)).toBe(true);
});

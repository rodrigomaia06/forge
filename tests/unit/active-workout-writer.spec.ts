import { test, expect } from '@playwright/test';
import type { Workout } from '../../src/types';
import { createActiveWorkoutWriter } from '../../src/state/activeWorkoutWriter';

const draft = (id: string) => ({ id } as Workout);

test('a failed latest snapshot remains available for retry', async () => {
  const writes: string[] = [];
  const failures: boolean[] = [];
  let fail = true;
  const writer = createActiveWorkoutWriter(async (workout) => {
    writes.push(workout.id);
    if (fail) throw new Error('Storage full');
  }, (failed) => failures.push(failed));
  expect(await writer.enqueue(draft('latest'))).toBe(false);
  fail = false;
  expect(await writer.flush()).toBe(true);
  expect(writes).toEqual(['latest', 'latest']);
  expect(failures).toEqual([true, false]);
});

test('a failed older write yields to the newest queued draft', async () => {
  const writes: string[] = [];
  let rejectOld!: () => void;
  const oldWrite = new Promise((_resolve, reject) => {
    rejectOld = () => reject(new Error('Storage full'));
  });
  const writer = createActiveWorkoutWriter(async (workout) => {
    writes.push(workout.id);
    if (workout.id === 'old') await oldWrite;
  }, () => {});
  const started = writer.enqueue(draft('old'));
  await Promise.resolve();
  const intermediate = writer.enqueue(draft('intermediate'));
  const latest = writer.enqueue(draft('latest'));
  rejectOld();
  expect(await Promise.all([started, intermediate, latest])).toEqual([true, true, true]);
  expect(writes).toEqual(['old', 'latest']);
});

test('stopping a draft writer drains the in-flight write and drops superseded drafts', async () => {
  let complete!: () => void;
  const inFlight = new Promise<void>((resolve) => { complete = resolve; });
  const writes: string[] = [];
  const writer = createActiveWorkoutWriter(async (workout) => {
    writes.push(workout.id);
    await inFlight;
    throw new Error('Storage full');
  }, () => {});
  void writer.enqueue(draft('old'));
  await Promise.resolve();
  void writer.enqueue(draft('latest'));
  const stopped = writer.stop();
  complete();
  await stopped;
  expect(await writer.flush()).toBe(true);
  expect(writes).toEqual(['old']);
});

import { expect, test } from '@playwright/test';
import { createRestNotificationQueue } from '../../src/state/restNotificationQueue';

test('a pending native permission request cannot leave an obsolete notification scheduled', async () => {
  const enqueue = createRestNotificationQueue();
  const actions: string[] = [];
  let releasePermission!: () => void;
  let beginPermission!: () => void;
  let handledClose!: () => void;
  const permission = new Promise<void>((resolve) => { releasePermission = resolve; });
  const began = new Promise<void>((resolve) => { beginPermission = resolve; });
  const closed = new Promise<void>((resolve) => { handledClose = resolve; });

  enqueue(async (isCurrent) => {
    beginPermission();
    await permission;
    if (isCurrent()) actions.push('old alert');
  }, () => actions.push('error'));
  await began;
  enqueue(async () => { actions.push('adjusted alert'); }, () => actions.push('error'));
  enqueue(async () => { actions.push('cancel'); handledClose(); }, () => actions.push('error'));
  releasePermission();
  await closed;

  expect(actions).toEqual(['cancel']);
});

test('native notification failure is surfaced and the queue can replace the alert again', async () => {
  const enqueue = createRestNotificationQueue();
  let resolveFailure!: () => void;
  const failed = new Promise<void>((resolve) => { resolveFailure = resolve; });
  enqueue(async () => { throw new Error('device scheduling failure'); }, resolveFailure);
  await failed;

  let resolveRetry!: () => void;
  const retried = new Promise<void>((resolve) => { resolveRetry = resolve; });
  enqueue(async () => { resolveRetry(); }, () => {});
  await retried;
});

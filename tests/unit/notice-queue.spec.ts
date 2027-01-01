import { expect, test } from '@playwright/test';

import {
  isTemporary,
  pushNotice,
  removeNotice,
  replaceNotice,
  type Notice,
  type NoticeInput,
} from '../../src/state/noticeQueue';

const notice = (id: string, input: Partial<NoticeInput> = {}): Notice => ({
  text: id,
  ...input,
  id,
  revision: 0,
});
const ids = (queue: Notice[]) => queue.map((item) => item.id);

test('failures and sticky or busy notices stay; the rest time out', () => {
  expect(isTemporary({ text: 'a' })).toBe(true);
  expect(isTemporary({ text: 'a', tone: 'failure' })).toBe(false);
  expect(isTemporary({ text: 'a', tone: 'failure', sticky: false })).toBe(true);
  expect(isTemporary({ text: 'a', sticky: true })).toBe(false);
  expect(isTemporary({ text: 'a', busy: true })).toBe(false);
});

test('a new notice replaces a temporary one and covers a sticky one', () => {
  let queue = pushNotice([], notice('first'));
  queue = pushNotice(queue, notice('second'));
  expect(ids(queue)).toEqual(['second']);
  queue = pushNotice(queue, notice('stays', { sticky: true }));
  expect(ids(queue)).toEqual(['stays']);
  queue = pushNotice(queue, notice('newer', { tone: 'failure' }));
  queue = pushNotice(queue, notice('short'));
  expect(ids(queue)).toEqual(['stays', 'newer', 'short']);
  expect(ids(removeNotice(queue, 'short'))).toEqual(['stays', 'newer']);
});

test('a notice that waits goes under a temporary one and shows after it', () => {
  const queue = pushNotice([notice('undo')], notice('reminder', { sticky: true, waits: true }));
  expect(ids(queue)).toEqual(['reminder', 'undo']);
  expect(ids(removeNotice(queue, 'undo'))).toEqual(['reminder']);
  expect(ids(pushNotice(queue, notice('next')))).toEqual(['reminder', 'next']);
  expect(ids(pushNotice([notice('failed', { tone: 'failure' })], notice('reminder', { sticky: true, waits: true })))).toEqual(['failed', 'reminder']);
});

test('the same testID replaces itself', () => {
  let queue = pushNotice([], notice('a', { sticky: true, testID: 'backup' }));
  queue = pushNotice(queue, notice('b', { sticky: true }));
  queue = pushNotice(queue, notice('c', { sticky: true, testID: 'backup' }));
  expect(ids(queue)).toEqual(['b', 'c']);
});

test('an update keeps the place and restarts; a gone notice is left alone', () => {
  const queue = [notice('busy', { busy: true }), notice('top', { sticky: true })];
  const next = replaceNotice(queue, 'busy', { text: 'Failed', tone: 'failure' });
  expect(next[0]).toEqual({ id: 'busy', revision: 1, text: 'Failed', tone: 'failure' });
  expect(ids(next)).toEqual(['busy', 'top']);
  expect(replaceNotice(queue, 'gone', { text: 'x' })).toBe(queue);
  expect(removeNotice(queue, 'gone')).toBe(queue);
});

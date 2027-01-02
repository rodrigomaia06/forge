import { expect, test } from '@playwright/test';

import {
  backupReminderNotice,
  backupSavedNotice,
  canRetry,
  localDataErrorMessage,
} from '../../src/state/noticeCopy';

const now = Date.parse('2026-09-30T12:00:00Z');
const lastSuccessAt = '2026-09-15T12:00:00Z';

test('the reminder says why in one line and at most one more', () => {
  expect(backupReminderNotice({ lastSuccessAt }, true, now)).toEqual({
    text: 'Last backup 15 days ago',
    detail: undefined,
  });
  expect(backupReminderNotice({}, false, now)).toEqual({
    text: 'No backup yet',
    detail: 'Automatic backup is off',
  });
  expect(backupReminderNotice({ lastError: 'x' }, true, now)).toEqual({
    text: 'Backup did not finish',
  });
  expect(backupReminderNotice({ folderUnavailable: true }, true, now).text).toBe(
    'Backup folder unavailable',
  );
  expect(backupReminderNotice({ cloud: 'no-space' }, true, now)).toMatchObject({
    text: 'iCloud is full',
    iCloudFull: true,
  });
  expect(backupReminderNotice({ cloud: 'error' }, true, now).text).toBe('iCloud copy failed');
});

test('a saved backup keeps only the useful detail', () => {
  expect(backupSavedNotice(undefined as never)).toEqual({ text: 'Backup saved', tone: 'success' });
  expect(backupSavedNotice('no-space')).toMatchObject({ tone: 'warning' });
});

test('a file Forge cannot read is not retried', () => {
  expect(canRetry(new Error('Storage is full'))).toBe(true);
  expect(canRetry(new Error('Not a compatible backup'))).toBe(false);
  expect(canRetry(new Error('Choose a Forge (.forge) file.'))).toBe(false);
  expect(localDataErrorMessage(new Error('boom'))).toBe('Your local data was not changed.');
});

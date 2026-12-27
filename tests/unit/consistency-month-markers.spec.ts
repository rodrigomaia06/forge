import { expect, test } from '@playwright/test';

// Node re-reads TZ on assignment, so the DST fall-back is exercised even when the
// suite runs without TZ. Restored afterwards: Playwright reuses workers.
let previousTz: string | undefined;
test.beforeAll(() => {
  previousTz = process.env.TZ;
  process.env.TZ = 'Europe/Lisbon';
});
test.afterAll(() => {
  if (previousTz === undefined) delete process.env.TZ;
  else process.env.TZ = previousTz;
});

test('month markers follow calendar months across the DST fall-back', async () => {
  const { consistencyMonthMarkers } = await import('../../src/domain/dashboard/widgetMetrics');
  const start = new Date(2025, 9, 20); // Mon 20 Oct 2025, local midnight; fall-back is Sun 26 Oct
  expect(start.getTimezoneOffset()).toBe(-60);
  const markers = consistencyMonthMarkers(start.getTime(), 11);
  // Mon 27 Oct is the first column after the fall-back; Mon 1 Dec is column 6 (Dec 1).
  // The old fixed-ms step computed Nov 30 23:00 for that column and mislabelled it November.
  expect(markers).toEqual([
    { col: 0, month: 9 },
    { col: 2, month: 10 }, // Mon 3 Nov
    { col: 6, month: 11 }, // Mon 1 Dec
  ]);
});

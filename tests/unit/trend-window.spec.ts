import { expect, test } from '@playwright/test';

import { trendWindow } from '../../src/domain/trends';

const e = (date: string, value: number) => ({ date, value });

test('a window starts from the last value before it', () => {
  const all = [e('2026-11-01', 80), e('2026-12-10', 79), e('2026-12-24', 78)];
  expect(trendWindow(all, '2026-12-21')).toEqual({ inWindow: [all[2]], series: [all[1], all[2]] });
});

test('a window with no entries draws the earlier value flat', () => {
  const all = [e('2026-11-01', 80), e('2026-12-10', 79)];
  expect(trendWindow(all, '2026-12-21')).toEqual({ inWindow: [], series: [all[1], all[1]] });
});

test('with nothing earlier the series is the window alone', () => {
  const all = [e('2026-12-22', 79), e('2026-12-24', 78)];
  expect(trendWindow(all, '2026-12-21')).toEqual({ inWindow: all, series: all });
  expect(trendWindow([e('2026-12-24', 78)], '2026-12-21').series).toHaveLength(1);
});

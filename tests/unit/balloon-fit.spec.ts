import { expect, test } from '@playwright/test';
import { balloonSpan, balloonWidth } from '../../src/domain/balloonFit';

test('the box hugs the longest line, not the width the text was given', () => {
  // A wrapped paragraph: the lines are narrower than the 262 they were laid out in.
  expect(balloonWidth([{ lines: [231.4, 244.2, 118], lead: 0 }], 14, 290)).toBe(274);
  expect(balloonWidth([{ lines: [80.5], lead: 0 }], 14, 290)).toBe(110);
});

test('a list hugs its longest point, bullet included, and never passes the maximum', () => {
  expect(balloonWidth([{ lines: [100], lead: 14 }, { lines: [150, 40], lead: 14 }], 14, 290)).toBe(193);
  expect(balloonWidth([{ lines: [300], lead: 14 }], 14, 290)).toBe(290);
});

const page = { screen: 420, margin: 20, overhang: 8, corner: 20 };

test('hangs from the button, inside the page margins', () => {
  // A button in a card: 8 past its edge.
  expect(balloonSpan({ ...page, width: 200, button: { x: 348, width: 32 } })).toEqual({ left: 188, width: 200 });
  // A button near the page margin: clamped to it.
  expect(balloonSpan({ ...page, width: 200, button: { x: 362, width: 32 } })).toEqual({ left: 200, width: 200 });
  // Mirrored on the left.
  expect(balloonSpan({ ...page, width: 200, button: { x: 40, width: 32 } })).toEqual({ left: 32, width: 200 });
});

test('a very narrow box still reaches the arrow', () => {
  expect(balloonSpan({ ...page, width: 30, button: { x: 362, width: 32 } })).toEqual({ left: 358, width: 42 });
  expect(balloonSpan({ ...page, width: 30, button: { x: 26, width: 32 } })).toEqual({ left: 20, width: 42 });
});

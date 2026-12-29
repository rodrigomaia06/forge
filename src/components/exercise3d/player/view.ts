// Where the camera looks when an exercise opens. scripts/exercise-3d/opening.mjs works it out and draws the still
// picture with it, so that the first live frame falls on the picture.
import type { Vec3 } from './asset';

/** Width over height of the picture, unless its view is wider. On a wider card more of the scene shows at its sides. */
export const ASPECT = 1.2;
/** The share of the width and of the height that fades into the card at each edge. */
export const FADE = 0.045;
/** How strongly a secondary muscle takes the colour of the primary one. */
export const SECONDARY = 0.5;

export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface View {
  center: Vec3;
  /** Degrees around the body: 0 is in front, 90 at its left side, 180 behind. */
  angle: number;
  /** Degrees above the horizon. */
  height: number;
  /** Metres the picture is tall at `ASPECT`. */
  tall: number;
  /** Width over height of the picture: more than `ASPECT` where nothing is above and below, as with a lying body. */
  aspect: number;
  /** The frame the loop opens at. */
  at: number;
  /** Metres it must be tall to show the whole body once turned, in equal steps all the way around from `angle`. */
  turn: number[];
}

/** How tall the picture is when the body is turned by some radians from where it opened. */
export function tallAt({ tall, turn }: View, turned: number) {
  const step = ((((turned / (2 * Math.PI)) % 1) + 1) % 1) * turn.length;
  const before = Math.floor(step) % turn.length;
  const share = (1 - Math.cos(Math.PI * (step - Math.floor(step)))) / 2;
  return Math.max(tall, turn[before] + share * (turn[(before + 1) % turn.length] - turn[before]));
}

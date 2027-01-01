/**
 * Where the (i) balloon sits across the screen. It is as wide as its longest line: a platform that reports the
 * full available width for wrapped text would otherwise leave empty space on the right, so the lines are measured.
 */

/** One paragraph, or one point of a list: its line widths, and what stands before them (the bullet and its gap). */
export interface BalloonRow {
  lines: readonly number[];
  lead: number;
}

/** Rounded up, plus a pixel, so that setting this width never wraps a line again. */
export function balloonWidth(rows: readonly BalloonRow[], padding: number, maxWidth: number): number {
  const longest = Math.max(0, ...rows.map((row) => row.lead + Math.max(0, ...row.lines)));
  return Math.min(maxWidth, Math.ceil(longest) + 1 + padding * 2);
}

/**
 * Hangs the box from its button, towards the middle of the screen: its outer edge a little past the button's, never
 * past the page margin. `corner` is how far from the box's sides the arrow's centre must stay, which widens a box
 * too narrow to reach the button.
 */
export function balloonSpan({
  width,
  button,
  screen,
  margin,
  overhang,
  corner,
}: {
  width: number;
  button: { x: number; width: number };
  screen: number;
  margin: number;
  overhang: number;
  corner: number;
}): { left: number; width: number } {
  const centre = button.x + button.width / 2;
  if (centre >= screen / 2) {
    const right = Math.min(button.x + button.width + overhang, screen - margin);
    const left = Math.max(margin, Math.min(right - width, centre - corner));
    return { left, width: right - left };
  }
  const left = Math.max(button.x - overhang, margin);
  const right = Math.min(screen - margin, Math.max(left + width, centre + corner));
  return { left, width: right - left };
}

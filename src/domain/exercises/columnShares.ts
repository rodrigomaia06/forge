/** About how many characters the columns hold together on one line, on the narrowest supported phone. */
const LINE = 38;
/** No column is narrower than its icon with some room around it. */
const NARROWEST = 8;

/** The fewest characters a column must hold for its text to take at most this many lines, broken between words. */
function widthFor(value: string, lines: number): number {
  const words = value.trim().split(/\s+/);
  let width = Math.max(...words.map((word) => word.length));
  for (; ; width++) {
    let used = 1;
    let length = -1;
    for (const word of words) {
      if (length + 1 + word.length > width) {
        used++;
        length = -1;
      }
      length += 1 + word.length;
    }
    if (used <= lines) return Math.max(NARROWEST, width);
  }
}

/**
 * How to share a row between texts side by side: so that the longest one takes as few lines as the row allows, and
 * then, shortest first, so that every text that still fits stays on one line. Text never breaks inside a word.
 */
export function columnShares(values: string[]): number[] {
  const sum = (sizes: number[]) => sizes.reduce((total, size) => total + size, 0);
  const most = Math.max(1, ...values.map((value) => value.trim().split(/\s+/).length));
  let shares: number[] = [];
  for (let lines = 1; lines <= most; lines++) {
    shares = values.map((value) => widthFor(value, lines));
    if (sum(shares) <= LINE) break;
  }
  let spare = LINE - sum(shares);
  const extra = values.map((value, index) => [widthFor(value, 1) - shares[index], index]).sort((a, b) => a[0] - b[0]);
  for (const [size, index] of extra) {
    if (size > spare) break;
    shares[index] += size;
    spare -= size;
  }
  return shares;
}

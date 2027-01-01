/**
 * The order of the bottom notice bar: a list where only the last entry shows. A temporary notice is
 * dropped by whatever comes next, so it can only ever be last; sticky ones stack under it and return. One that
 * `waits` goes under it at once.
 * Pure logic for `NoticeContext.tsx`.
 */
import type { IconName } from '../types';

export type NoticeTone = 'neutral' | 'success' | 'warning' | 'failure';

export interface NoticeInput {
  /** One short line. */
  text: string;
  detail?: string;
  /** Only colours the small icon. */
  tone?: NoticeTone;
  icon?: IconName;
  /** Closes the bar, then runs. */
  action?: { label: string; onPress: () => void };
  /** Stays until used or closed, with a close control; failures default to true. */
  sticky?: boolean;
  /** Shows after a temporary notice, such as Undo, instead of taking its place: nobody asked for this one. */
  waits?: boolean;
  /** Progress: a spinner for the icon, no action, and it neither times out nor closes. */
  busy?: boolean;
  /** Closed by the user or timed out, not when the action ran or it was replaced. */
  onDismiss?: () => void;
  /** A notice replaces the one with the same testID. */
  testID?: string;
}

export interface Notice extends NoticeInput {
  id: string;
  /** Grows with each update, so the timer and the announcement start again. */
  revision: number;
}

export const NOTICE_DURATION = 6000;
export const NOTICE_DURATION_SCREEN_READER = 15000;

export function isSticky(notice: NoticeInput): boolean {
  return notice.sticky ?? notice.tone === 'failure';
}

export function isTemporary(notice: NoticeInput): boolean {
  return !notice.busy && !isSticky(notice);
}

export function pushNotice(queue: Notice[], notice: Notice): Notice[] {
  const others = queue.filter((item) => !notice.testID || item.testID !== notice.testID);
  const last = others.at(-1);
  if (notice.waits && last && isTemporary(last)) return [...others.slice(0, -1), notice, last];
  return [...others.filter((item) => !isTemporary(item)), notice];
}

export function replaceNotice(queue: Notice[], id: string, input: NoticeInput): Notice[] {
  if (!queue.some((item) => item.id === id)) return queue;
  return queue.map((item) =>
    item.id === id ? { ...input, id, revision: item.revision + 1 } : item,
  );
}

export function removeNotice(queue: Notice[], id: string): Notice[] {
  return queue.some((item) => item.id === id) ? queue.filter((item) => item.id !== id) : queue;
}

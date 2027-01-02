/**
 * Settings changes show at once and are stored one at a time. Each is written on top of what storage holds,
 * and what is on screen is that plus the changes still waiting. So a failed write just leaves the list:
 * the later ones, functions included, are computed again without it, and none of them stores or drops
 * what it did. A change computed from the screen's values must therefore be a function.
 */
import type { SettingsContextValue, SettingsPreferences } from '../types';

type Change = Parameters<SettingsContextValue['updatePreferences']>[0];

export function createPreferencesQueue({ initial, load, save, publish }: {
  initial: SettingsPreferences;
  load: () => Promise<SettingsPreferences>;
  save: (preferences: SettingsPreferences) => Promise<void>;
  publish: (preferences: SettingsPreferences) => void;
}) {
  let stored = initial;
  let shown = initial;
  let tail: Promise<unknown> = Promise.resolve();
  const pending: Change[] = [];
  const apply = (state: SettingsPreferences, change: Change): SettingsPreferences =>
    ({ ...state, ...(typeof change === 'function' ? change(state) : change) });
  const show = (next: SettingsPreferences) => { shown = next; publish(next); };
  const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
    const done = tail.then(job);
    tail = done.catch(() => undefined);
    return done;
  };

  return {
    /** Resolves when the write ends: true once it is stored. */
    update(change: Change): Promise<boolean> {
      const next = apply(shown, change);
      pending.push(change);
      show(next);
      return enqueue(async () => {
        const writing = apply(stored, change);
        try {
          await save(writing);
          stored = writing;
          pending.shift();
          return true;
        } catch {
          pending.shift();
          show(pending.reduce(apply, stored));
          return false;
        }
      });
    },
    /** After the queued writes, so it never reads storage that one of them is about to change. */
    reload: (): Promise<void> => enqueue(async () => {
      stored = await load();
      show(pending.reduce(apply, stored));
    }),
    flush: (): Promise<unknown> => tail,
  };
}

import type { Workout } from '../types';

/** Coalesce rapid edits while keeping the newest draft available after a failed write. */
export function createActiveWorkoutWriter(
  persist: (workout: Workout) => Promise<void>,
  reportError: (failed: boolean) => void,
) {
  let pending: Workout | null = null;
  let writing: Promise<boolean> | null = null;

  function flush(): Promise<boolean> {
    if (writing) return writing;
    if (!pending) return Promise.resolve(true);
    writing = Promise.resolve().then(async () => {
      try {
        while (pending) {
          const draft = pending;
          pending = null;
          try {
            await persist(draft);
            reportError(false);
          } catch {
            reportError(true);
            if (!pending) {
              pending = draft;
              return false;
            }
          }
        }
        return true;
      } finally {
        writing = null;
      }
    });
    return writing;
  }

  return {
    enqueue(workout: Workout) {
      pending = workout;
      return flush();
    },
    flush,
    async stop() {
      pending = null;
      await writing;
      pending = null;
    },
  };
}

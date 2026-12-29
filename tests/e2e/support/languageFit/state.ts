/**
 * A named app state and what its steps can do. State names are `area/what`, stable and language-independent.
 * To add states, call `state()` in a file under `states/` and import that file in `states/index.ts`.
 */
import type { Page } from '@playwright/test';

import type { Language } from '../../../../src/i18n/languages';
import type { Translate } from '../../../../src/i18n/translate';
import type { Seed } from './seed';

export const AREAS = ['dashboard', 'live', 'history', 'plans', 'settings', 'exercises'] as const;
export type Area = (typeof AREAS)[number];

export interface OpenOptions {
  /** Start from months of long data (default) or a fresh install. */
  data?: 'rich' | 'empty';
  /** Change the seed before the app reads it. */
  seed?: (seed: Seed) => void;
  /** Local hour of the seeded day (default 14). */
  hour?: number;
}

export interface CaptureOptions {
  /** Added to the state name, for a second capture in one state. */
  suffix?: string;
  /** `current` keeps the scroll position and takes one image; the default walks the whole scroller. */
  scroll?: 'all' | 'current';
}

export interface FitApp {
  page: Page;
  lang: Language;
  t: Translate;
  /** Seed storage, set the clock and load the app. Call once, first. */
  open: (options?: OpenOptions) => Promise<void>;
  /** Image and fit check now. A state that never calls it is captured when its steps end. */
  capture: (options?: CaptureOptions) => Promise<void>;
}

export interface FitState {
  name: string;
  area: Area;
  steps: (app: FitApp) => Promise<void>;
}

export const states: FitState[] = [];

export function state(name: string, area: Area, steps: FitState['steps']): void {
  if (states.some((item) => item.name === name)) throw new Error(`Duplicate language-fit state ${name}`);
  states.push({ name, area, steps });
}

/** Make every later save of a storage key that starts with `prefix` fail, for the app's error states. */
export async function failWrites(page: Page, prefix = '@forge/'): Promise<void> {
  await page.evaluate((failing) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name.startsWith(failing)) throw new Error('Storage is full');
      write.call(this, name, value);
    };
  }, prefix);
}

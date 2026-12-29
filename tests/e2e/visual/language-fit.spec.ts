/**
 * Every text fits in every interface language: opens each named state and flags text that is cut, outside its
 * container, overlapping or split inside a word. `FIT_OUT` turns the run into a capture of every language for people
 * to look at (see `support/languageFit/options.ts`); states are in `support/languageFit/states/`.
 */
import { expect, test } from '@playwright/test';

import { englishBaseline, fitContext, runState } from '../support/languageFit/capture';
import { fitAreas, fitLanguages, fitOut, fitThemes } from '../support/languageFit/options';
import type { FlagType } from '../support/languageFit/fitCheck';
import { AREAS, states } from '../support/languageFit/state';
import '../support/languageFit/states';

const areas = fitAreas(AREAS);
const out = fitOut();
/** Uneven heights, extra lines and tight edges are for a person to judge. */
const JUDGED: FlagType[] = ['wraps', 'uneven', 'tight'];
/** A row held open by a swipe slides past the edge and over its actions on purpose; the same screens are also checked closed. */
const SWIPED: FlagType[] = ['clipped', 'outside', 'overlap'];
/** A card keeps its layout in every language, so its line of counts may end in an ellipsis (typography.md). */
const CARD_COUNTS = /^\d+\s\S+(,| ·)\s\d+\s\S+$/;

for (const lang of fitLanguages()) {
  for (const theme of fitThemes()) {
    test.describe(`${lang} ${theme}`, () => {
      test.use(fitContext(lang, theme));

      for (const item of states.filter((entry) => areas.includes(entry.area))) {
        test(item.name, async ({ page, browser, contextOptions }, testInfo) => {
          const use = testInfo.project.use;
          test.skip(use.isMobile !== true, 'Fit is checked in the phone profiles.');
          test.skip(!out && testInfo.project.name !== 'samsung-galaxy-s24', 'The narrower phone is the stricter one.');
          // Long pages on mobile WebKit, run beside their English baseline, pass 30 s on a busy machine.
          test.setTimeout(90_000);
          const options = { lang, theme, project: testInfo.project.name, out, english: null };
          const device = {
            ...contextOptions,
            baseURL: use.baseURL,
            viewport: use.viewport,
            userAgent: use.userAgent,
            isMobile: use.isMobile,
            hasTouch: use.hasTouch,
          };
          const results = await runState(page, item, {
            ...options,
            english: !out || lang === 'en' ? null : englishBaseline(browser, device, item, options),
          });
          // A user's own name and a card's counts may end in an ellipsis (typography.md); every other flag is a fault.
          const faults = results.flatMap((result) =>
            result.flags
              .filter((flag) => !(flag.type === 'truncated' && (flag.kind === 'name' || CARD_COUNTS.test(flag.text))) && (out || !JUDGED.includes(flag.type)))
              .filter((flag) => !(result.state.includes('swipe') && SWIPED.includes(flag.type)))
              .map((flag) => `${result.state}: ${flag.type} "${flag.text}" ${flag.detail}`),
          );
          if (out) testInfo.annotations.push({ type: 'fit', description: faults.join('\n') });
          else expect(faults).toEqual([]);
        });
      }
    });
  }
}

# Forge public website

Static landing, privacy and support pages, with no backend and no analytics. Everything is self-hosted. The theme button saves `forge-site-theme` in the browser's local storage. What the site has to look like and do is in [website.md](../.agents/docs/product/website.md).

## Run it

`python3 -m http.server 9022 --directory website` serves the pages. Use any port but 9021, which the app's Playwright suite uses. To check the hero video you need a server that supports byte ranges, which this one does not. Check the three pages in both themes and in the phone profiles of `playwright.config.ts`.

## Publish

GitHub Pages serves the root of the `gh-pages` branch at https://rodrigomaia06.github.io/forge/. That branch has only the HTML, CSS, JavaScript, `.nojekyll` and `assets/`. Don't put this README, private data or unfinished app work there.

When you change the CSS or JavaScript, change the `?v=` in the three HTML pages too, so browsers don't mix old files with the new pages.

## Images

- **Captures:** `npm run website:captures` makes the gallery, the hero still and the hero video, with made-up workouts in the browser version of the app. It needs ffmpeg. They are 1260 × 2736, the shape of the opening in the phone frame, so nothing is stretched. The hero video cross-fades between tabs and plays at 1.5× speed.
- **Phone frame:** `assets/iphone-frame.webp` is a downloaded frame. Its source and terms are in [IPHONE-FRAME-SOURCE.txt](assets/IPHONE-FRAME-SOURCE.txt).
- **Hand:** `assets/hero-hand.webp` was made with an image generator. The phone it holds is masked in CSS, so only the frame above shows.
- **Icons:** `assets/icons.svg` has only the Tabler icons the site uses, with their licence in [TABLER-LICENSE.txt](assets/TABLER-LICENSE.txt).
- **Favicon:** `assets/favicon.svg` embeds the 1024 pixel app icon.

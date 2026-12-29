// Packs the 3D exercise animations Forge ships, from a checkout of
// https://github.com/cihataykas/talktofit-3d-exercises (MIT) and Forge's own movements in scripts/exercise-motions:
//   node scripts/pack-exercise-3d.mjs <checkout>                 everything (minutes)
//   node scripts/pack-exercise-3d.mjs <checkout> <id> <id>       only these Forge exercises
//   node scripts/pack-exercise-3d.mjs <checkout> [ids] --stills  only their openings and still pictures
// It needs Playwright's Chromium, and uv when a movement of Forge's own has changed. The same input gives the same files.
//
// Inputs, both keyed by Forge catalogue id:
// - scripts/exercise-3d-clips.json: the clip of each exercise.
// - scripts/exercise-3d-openings.json: how an exercise opens, where the automatic choice (scripts/exercise-3d/opening.mjs)
//   is not the best. All fields are optional:
//     angle   degrees around the body: 0 in front, 90 at its left side, 180 (or -180) behind, -90 at its right side
//     height  degrees the camera is above the horizon
//     zoom    how much larger than the whole body, what it holds and what it moves just fitting: 1.2 is a fifth larger
//     center  [right, up]: moves the picture by this share of its width and height
//     at      the moment of the loop it opens at, from 0 to 1
//
// To add an exercise:
// 1. Give its catalogue id a clip in scripts/exercise-3d-clips.json. The clips there are, with their names, are in the
//    checkout's data/catalog.json.
// 2. Where none fits, write the movement in a file of scripts/exercise-motions, like the ones there, and give it the clip
//    id `forge-<Forge id>`. The checkout's motions/README.md explains how movements are written; packing builds it.
// 3. Pack that id, and look at it with scripts/exercise-3d-sheet.mjs: some moments of its loop, light and dark.
// 4. Where the opening is not good, choose another in scripts/exercise-3d-openings.json and pack the id with --stills.
// tests/unit/exercise-3d.spec.ts checks the packed files, and that no strength exercise is without an animation.
//
// Outputs: assets/exercise3d (the shared body, skin picture, weights and machines, and a clip and still picture per
// exercise), src/data/exercise3dClips.json and src/data/exercise3d.ts. Only the male body and the correct form are kept,
// and each exercise colours exactly the muscles its catalogue entry has a skin area for.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { onPages, root } from './exercise-3d/browser.mjs';
import * as convert from './exercise-3d/convert.mjs';
import { Source } from './exercise-3d/source.mjs';

/** The still pictures: this share of the player's own pixels on a phone, and the quality of the WebP. */
const STILL = { scale: 1, quality: 0.85 };
const SKIN = { size: 2048, quality: 0.9 };

const [checkout, ...rest] = process.argv.slice(2);
if (!checkout || checkout.startsWith('--')) {
  throw new Error('Usage: node scripts/pack-exercise-3d.mjs <path to talktofit-3d-exercises> [Forge ids] [--stills]');
}
const onlyStills = rest.includes('--stills');
const chosen = rest.filter((argument) => !argument.startsWith('--'));

const json = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const assets = join(root, 'assets/exercise3d');
const clipOf = json('scripts/exercise-3d-clips.json');
const openings = json('scripts/exercise-3d-openings.json');
const catalogue = new Map(json('src/data/catalog/forge_exercise_catalog_v3_flat.json').exercises.map((item) => [item.id, item]));
const INDEX = 'src/data/exercise3dClips.json';
const index = existsSync(join(root, INDEX)) ? json(INDEX) : {};
const accent = readFileSync(join(root, 'src/components/anatomy/MuscleMap.tsx'), 'utf8').match(/HEATMAP_ACCENT = '(#\w+)'/)[1];
const { SECONDARY } = await import('../src/components/exercise3d/player/view.ts');

const ids = chosen.length ? chosen : Object.keys(clipOf);
for (const id of [...ids, ...Object.keys(openings)]) {
  if (!clipOf[id]) throw new Error(`"${id}" is not in scripts/exercise-3d-clips.json`);
  if (!catalogue.has(id)) throw new Error(`"${id}" is not in the Forge catalogue`);
}
for (const [id, opening] of Object.entries(openings)) {
  const unknown = Object.keys(opening).filter((key) => !['angle', 'height', 'zoom', 'center', 'at'].includes(key));
  if (unknown.length) throw new Error(`"${id}" has an unknown opening field: ${unknown}`);
}

const source = new Source(resolve(checkout));
source.build([...new Set(ids.map((id) => clipOf[id]))]);
mkdirSync(assets, { recursive: true });
const write = (name, bytes) => writeFileSync(join(assets, name), bytes);
const started = Date.now();
const log = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(0).padStart(4)}s  ${text}`);

const slug = (muscle) => muscle.toLowerCase().replace(/[^a-z]/g, '');
const zones = source.zones();
zones.abs = zones.core;
delete zones.core;

const files = new Map();
if (!onlyStills) {
  const { file, vertices } = convert.body(source.pair('rigs', 'body-grip-male'), zones);
  write('body.bin', file);
  const shared = new convert.Body(await convert.read(file));
  const rigs = {};
  let worst = 0;
  for (const clip of new Set(ids.map((id) => clipOf[id]))) {
    const original = source.clip(clip);
    const { rig, prop, stationary, pieces = [], rigid = [] } = original.header;
    if (!rigs[rig]) {
      const packed = convert.rig(rig, source.pair('rigs', rig), vertices, shared);
      write(`${rig}.bin`, packed);
      rigs[rig] = await convert.read(packed);
    }
    const machines = [...new Set([prop, stationary, ...pieces.map(([name]) => name), ...rigid].filter(Boolean))];
    for (const name of machines) {
      if (!files.has(name)) write(`${name}.bin`, convert.equipment(source.pair('equipment', name)));
      files.set(name, true);
    }
    const packed = convert.clip(original);
    try {
      worst = Math.max(worst, await convert.check(original, packed, { body: shared, rigs }));
    } catch (error) {
      throw new Error(`${clip}: ${error.message}`, { cause: error });
    }
    write(`clip-${clip}.bin`, packed);
    files.set(clip, [rig, ...machines]);
  }
  log(`${ids.length} exercises packed; no pose moved by more than ${(1000 * worst).toFixed(2)} mm`);
}

if (!onlyStills && !chosen.length) {
  write('skin-source.jpg', readFileSync(source.path('skins', 'male.jpg')));
  const [skin] = await onPages([SKIN], (page, { size, quality }) =>
    page.evaluate(([...options]) => window.exercise3d.shrink(...options), ['/assets/skin-source.jpg', size, quality]),
  );
  rmSync(join(assets, 'skin-source.jpg'));
  write('skin.webp', Buffer.from(skin, 'base64'));
}

let done = 0;
await onPages(ids, async (page, id) => {
  const { primaryMuscle, secondaryMuscles = [] } = catalogue.get(id);
  const muscles = [primaryMuscle, ...secondaryMuscles].map(slug).filter((muscle) => zones[muscle]);
  const strengths = muscles.map((muscle) => (muscle === slug(primaryMuscle) ? 1 : SECONDARY));
  const exercise = { clip: clipOf[id], muscles };
  const [view, hint, still] = await page.evaluate(
    async ([exercise, strengths, from, wanted, options]) => {
      const { view, hint } = await window.exercise3d.open(exercise, strengths, from, wanted);
      return [view, hint, await window.exercise3d.still({ ...exercise, view }, strengths, options)];
    },
    [exercise, strengths, source.clip(clipOf[id]).header.camera.from, openings[id], { ...STILL, accent }],
  );
  write(`still-${id}.webp`, Buffer.from(still, 'base64'));
  index[id] = { ...exercise, files: files.get(clipOf[id]) ?? index[id]?.files, hint, view };
  if (++done % 25 === 0) log(`${done} of ${ids.length} still pictures`);
});

for (const id of Object.keys(index)) if (!clipOf[id]) delete index[id];
const entries = Object.entries(index).sort(([a], [b]) => (a < b ? -1 : 1));
writeFileSync(join(root, INDEX), `{\n${entries.map(([id, entry]) => `  "${id}": ${JSON.stringify(entry)}`).join(',\n')}\n}\n`);
const used = new Set([
  'body.bin',
  'skin.webp',
  ...entries.flatMap(([id, { clip, files }]) => [`still-${id}.webp`, `clip-${clip}.bin`, ...files.map((name) => `${name}.bin`)]),
]);
for (const name of readdirSync(assets)) if (/\.(bin|jpg|webp)$/.test(name) && !used.has(name)) rmSync(join(assets, name));
for (const name of used) if (!existsSync(join(assets, name))) throw new Error(`${name} is missing: pack everything once`);

const table = (names, key) => names.map((name) => `  '${key(name)}': () => require('../../assets/exercise3d/${name}'),`).join('\n');
const sorted = [...used].sort();
writeFileSync(
  join(root, 'src/data/exercise3d.ts'),
  `// Generated by scripts/pack-exercise-3d.mjs from talktofit-3d-exercises ${source.revision}. Do not edit.
import type { Corner, View } from '../components/exercise3d/player/view';
import clips from './exercise3dClips.json';

/** The 3D animation of a catalogue exercise. */
export interface Exercise3d {
  clip: string;
  /** The muscles it colours, by their catalogue id without dashes, the primary one first. */
  muscles: readonly string[];
  /** The body, weights and machines it needs beside the clip and the files all exercises share. */
  files: readonly string[];
  /** The emptiest corner of the picture, for the hint to drag it. */
  hint: Corner;
  view: View;
}

export const exercise3dClips = clips as unknown as Readonly<Record<string, Exercise3d | undefined>>;

/** The packed files as bundled assets. They are functions so that starting the app does not register them all. */
export const exercise3dFiles: Readonly<Record<string, (() => number) | undefined>> = {
${table(sorted.filter((name) => !name.startsWith('still-')), (name) => name)}
};

/** The picture of each exercise as its animation opens, by exercise id. */
export const exercise3dStills: Readonly<Record<string, (() => number) | undefined>> = {
${table(sorted.filter((name) => name.startsWith('still-')), (name) => name.slice(6, -5))}
};
`,
);
log(`${ids.length} of ${entries.length} exercises, ${used.size} files`);

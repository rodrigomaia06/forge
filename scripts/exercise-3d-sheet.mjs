// Draws packed exercises exactly as their card opens in the app, many on one picture with their names:
//   node scripts/exercise-3d-sheet.mjs <Forge ids, or --all> --out sheet.png
//     --dark           the dark theme (light without it)
//     --moments 4      this many moments of the loop, evenly spaced from its start, in place of the opening one
//     --turns 0,90     the same body turned by these degrees, as a drag does
//     --columns 4      cards in a row
//     --width 320      pixels of a card
// Run it after scripts/pack-exercise-3d.mjs has packed those exercises.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { HEIGHT, onPages, root, WIDTH } from './exercise-3d/browser.mjs';
import './exercise-3d/convert.mjs';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    all: { type: 'boolean' },
    out: { type: 'string' },
    dark: { type: 'boolean' },
    moments: { type: 'string' },
    turns: { type: 'string', default: '0' },
    columns: { type: 'string' },
    width: { type: 'string', default: '320' },
  },
});
const read = (path) => readFileSync(join(root, path), 'utf8');
const index = JSON.parse(read('src/data/exercise3dClips.json'));
const ids = options.all ? Object.keys(index) : positionals;
if (!options.out || !ids.length) throw new Error('Usage: node scripts/exercise-3d-sheet.mjs <Forge ids, or --all> --out sheet.png');
for (const id of ids) if (!index[id]) throw new Error(`"${id}" is not packed`);

const { SECONDARY } = await import('../src/components/exercise3d/player/view.ts');
const catalogue = new Map(JSON.parse(read('src/data/catalog/forge_exercise_catalog_v3_flat.json')).exercises.map((item) => [item.id, item]));
const accent = read('src/components/anatomy/MuscleMap.tsx').match(/HEATMAP_ACCENT = '(#\w+)'/)[1];
const [light, dark] = [...read('src/theme/tokens.ts').matchAll(/^\s+surface: '(#\w+)'/gm)].map(([, colour]) => colour);
const background = options.dark ? dark : light;

const count = Number(options.moments ?? 0);
const moments = count ? Array.from({ length: count }, (_, i) => i / count) : [undefined];
const turns = options.turns.split(',').map(Number);
const cells = ids.flatMap((id) => turns.flatMap((turn) => moments.map((at) => ({ id, turn, at }))));
const width = Number(options.width);
const pictures = await onPages(cells, (page, { id, turn, at }) => {
  const { primaryMuscle } = catalogue.get(id);
  const strengths = index[id].muscles.map((muscle) => (muscle === primaryMuscle.replace(/[^a-z]/g, '') ? 1 : SECONDARY));
  return page.evaluate((job) => window.exercise3d.card(...job), [index[id], strengths, { accent, background, at, turn }, width]);
});

const columns = Number(options.columns ?? (cells.length > ids.length ? turns.length * moments.length : Math.min(6, Math.ceil(Math.sqrt(cells.length)))));
const label = ({ id, turn, at }) => [id, turn && `${turn}°`, at !== undefined && at.toFixed(2)].filter(Boolean).join('  ');
const [sheet] = await onPages([null], (page) =>
  page.evaluate((job) => window.exercise3d.sheet(...job), [
    cells.map((cell, i) => [label(cell), pictures[i]]),
    { columns, width, height: Math.round((width * HEIGHT) / WIDTH), background, dark: Boolean(options.dark) },
  ]),
);
writeFileSync(options.out, Buffer.from(sheet, 'base64'));
console.log(`${ids.length} exercises on ${options.out}`);

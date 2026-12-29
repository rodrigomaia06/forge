// Packs the 3D exercise animations Forge ships, from a checkout of
// https://github.com/cihataykas/talktofit-3d-exercises (MIT):
//   node scripts/pack-exercise-3d.mjs <path to the checkout>
// To add or swap an exercise, edit CLIPS (Forge catalogue id -> clip id) and run it again.
// Each clip colours exactly the muscles the Forge catalogue gives its exercise, whatever upstream chose.
// It keeps only the male body and the correct form, drops the "common mistake" forms, and joins
// each header and payload into one TTF1 file. It writes assets/exercise3d/*.bin and
// src/data/exercise3d.ts.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const CLIPS = {
  'barbell-bench-press': 'barbell-bench-press',
  'barbell-squat': 'barbell-squat',
  'lat-pulldown': 'lat-pulldown',
  'leg-press': 'machine-leg-press',
  'dumbbell-lateral-raise': 'dumbbell-lateral-raise',
};

const checkout = process.argv[2];
if (!checkout) throw new Error('Usage: node scripts/pack-exercise-3d.mjs <path to talktofit-3d-exercises>');
const source = join(resolve(checkout), 'data');
const root = resolve(import.meta.dirname, '..');
const assets = join(root, 'assets/exercise3d');
const revision = execFileSync('git', ['-C', resolve(checkout), 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

const forge = JSON.parse(readFileSync(join(root, 'src/data/catalog/forge_exercise_catalog_v3_flat.json'), 'utf8'));
const known = new Map(forge.exercises.map((exercise) => [exercise.id, exercise]));
const upstream = new Map(JSON.parse(readFileSync(join(source, 'catalog.json'), 'utf8')).map((item) => [item.id, item]));

/** "TTF1", the payload offset (a multiple of 16), the JSON header, the payload. */
function pack(header, sections) {
  const layout = {};
  const parts = [];
  let size = 0;
  for (const [key, bytes] of sections) {
    const padding = (4 - (size % 4)) % 4;
    parts.push(Buffer.alloc(padding), bytes);
    size += padding;
    layout[key] = [size, bytes.length];
    size += bytes.length;
  }
  const json = Buffer.from(JSON.stringify({ ...header, layout }));
  const start = Math.ceil((8 + json.length) / 16) * 16;
  const head = Buffer.alloc(start, ' ');
  head.write('TTF1', 0, 'latin1');
  head.writeUInt32LE(start, 4);
  json.copy(head, 8);
  return Buffer.concat([head, ...parts]);
}

const slices = (layout, bytes, start = 0) =>
  Object.entries(layout).map(([key, [offset, length]]) => [
    key,
    bytes.subarray(start + offset, start + offset + length),
  ]);

const slug = (muscle) => muscle.toLowerCase().replace(/[^a-z]/g, '');
/** Forge muscles that upstream names otherwise. */
const UPSTREAM_NAMES = { abs: 'core' };

function readClip(id) {
  const bytes = readFileSync(join(source, 'clips', `${id}-male.bin`));
  const start = bytes.readUInt32LE(4);
  return { bytes, start, json: JSON.parse(bytes.toString('utf8', 8, start)) };
}

/**
 * The triangles of each muscle on a body. A clip only lists its own muscles, so they come from every clip of
 * that body; where two muscles meet, a clip gives the triangles to one of them, so the largest zone is the whole one.
 */
const zones = new Map();
for (const { id, muscles } of upstream.values()) {
  if (!existsSync(join(source, 'clips', `${id}-male.bin`))) continue;
  const { bytes, start, json } = readClip(id);
  const [offset] = json.layout.faces;
  let at = start + offset;
  json.counts.slice(1).forEach((size, i) => {
    const length = (size / 3) * 2;
    const triangles = Array.from({ length: size / 3 }, (_, face) => bytes.readUInt16LE(at + 2 * face));
    const key = `${json.rig} ${slug(muscles[i].name)}`;
    if (!(zones.get(key)?.length >= triangles.length)) zones.set(key, triangles);
    at += length;
  });
}

function packClip(id, muscles) {
  const { bytes, start, json } = readClip(id);
  const { layout, rigHash, guides, timings, offsets, overheadSwitch, ...header } = json;
  // A shared triangle takes the colour of the first muscle in the list, which starts with the primary one.
  const taken = new Set();
  const faces = muscles.map((muscle) => {
    const zone = zones.get(`${header.rig} ${UPSTREAM_NAMES[muscle] ?? muscle}`);
    if (!zone) throw new Error(`"${id}" cannot colour "${muscle}"`);
    const own = zone.filter((face) => !taken.has(face));
    own.forEach((face) => taken.add(face));
    return own;
  });
  const sizes = faces.map((zone) => zone.length * 3);
  const total = header.counts.reduce((sum, size) => sum + size);
  header.counts = [total - sizes.reduce((sum, size) => sum + size), ...sizes];
  const good = header.paths.good;
  const keep = new Set(['depth', 'faces', good, `${good}Bar`, `${good}Parts`, `${good}Rigid`]);
  const kept = Object.fromEntries(Object.entries(layout).filter(([key]) => keep.has(key)));
  const sections = slices(kept, bytes, start).map(([key, part]) => [key, key === 'faces' ? Buffer.from(new Uint16Array(faces.flat()).buffer) : part]);
  return { header, file: pack({ ...header, paths: { good } }, sections) };
}

function packPair(folder, name) {
  const { layout, ...header } = JSON.parse(readFileSync(join(source, folder, `${name}.json`), 'utf8'));
  return pack(header, slices(layout, readFileSync(join(source, folder, `${name}.bin`))));
}

mkdirSync(assets, { recursive: true });
for (const file of readdirSync(assets)) if (/\.(bin|jpg)$/.test(file)) rmSync(join(assets, file));

const files = new Set();
const save = (name, bytes) => {
  if (files.has(name)) return;
  files.add(name);
  writeFileSync(join(assets, name), bytes);
};
const clips = [];
for (const [forgeId, clipId] of Object.entries(CLIPS)) {
  if (!known.has(forgeId)) throw new Error(`"${forgeId}" is not in the Forge catalogue`);
  const { primaryMuscle, secondaryMuscles = [] } = known.get(forgeId);
  const muscles = [primaryMuscle, ...secondaryMuscles].map(slug);
  const { header, file } = packClip(clipId, muscles);
  save(`clip-${clipId}.bin`, file);
  save(`${header.rig}.bin`, packPair('rigs', header.rig));
  const equipment = [
    header.prop,
    header.stationary,
    ...(header.pieces ?? []).map(([name]) => name),
    ...(header.rigid ?? []),
  ].filter(Boolean);
  for (const name of equipment) save(`${name}.bin`, packPair('equipment', name));
  clips.push([forgeId, clipId, muscles]);
}
copyFileSync(join(source, 'skins/male.jpg'), join(assets, 'skin-male.jpg'));
files.add('skin-male.jpg');

writeFileSync(
  join(root, 'src/data/exercise3d.ts'),
  `// Generated by scripts/pack-exercise-3d.mjs from talktofit-3d-exercises ${revision}.
// Do not edit: change CLIPS in the script and run it again.

/** The 3D animation of a catalogue exercise: its clip, and the muscles it colours, in the order of the clip. */
export type Exercise3d = { clip: string; muscles: readonly string[] };

export const exercise3dClips: Readonly<Record<string, Exercise3d | undefined>> = {
${clips.map(([id, clip, muscles]) => `  '${id}': { clip: '${clip}', muscles: [${muscles.map((muscle) => `'${muscle}'`).join(', ')}] },`).join('\n')}
};

/** Every packed file as a bundled asset, by the name the player asks for. */
export const exercise3dFiles: Readonly<Record<string, number | undefined>> = {
${[...files].sort().map((name) => `  '${name}': require('../../assets/exercise3d/${name}'),`).join('\n')}
};
`,
);
console.log(`${clips.length} exercises, ${files.size} files`);

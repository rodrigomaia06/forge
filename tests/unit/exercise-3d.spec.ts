import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

// The packed files are read here as text and bytes: exercise3d.ts requires binaries only Metro can load.
const packed = readFileSync(resolve('src/data/exercise3d.ts'), 'utf8');
const clips = [...packed.matchAll(/^ {2}'([^']+)': \{ clip: '([^']+)', muscles: \[([^\]]+)\] \}/gm)].map(
  ([, id, clip, muscles]) => ({ id, clip, muscles: muscles.replace(/[' ]/g, '').split(',') }),
);
const files = [...packed.matchAll(/require\('\.\.\/\.\.\/(assets\/exercise3d\/([^']+))'\)/g)];
const names = new Set(files.map(([, , name]) => name));
const catalogue = new Map(
  (JSON.parse(readFileSync(resolve('src/data/catalog/forge_exercise_catalog_v3_flat.json'), 'utf8')) as {
    exercises: { id: string; primaryMuscle: string; secondaryMuscles?: string[] }[];
  }).exercises.map(({ id, primaryMuscle, secondaryMuscles = [] }) => [
    id,
    [primaryMuscle, ...secondaryMuscles].map((muscle) => muscle.replace(/[^a-z]/g, '')),
  ]),
);

test('every 3D animation belongs to a catalogue exercise and ships every file it plays', () => {
  expect(clips.length).toBeGreaterThan(0);
  for (const [, path] of files) expect(existsSync(resolve(path)), path).toBe(true);
  for (const { id, clip, muscles } of clips) {
    expect(muscles, `${id} colours the muscles its legend names`).toEqual(catalogue.get(id));
    const bytes = readFileSync(resolve(`assets/exercise3d/clip-${clip}.bin`));
    expect(bytes.toString('latin1', 0, 4)).toBe('TTF1');
    const header = JSON.parse(bytes.toString('utf8', 8, bytes.readUInt32LE(4)));
    expect(Object.keys(header.paths)).toEqual(['good']);
    expect(muscles).toHaveLength(header.counts.length - 1);
    const [offset, length] = header.layout.faces;
    const start = bytes.readUInt32LE(4) + offset;
    const faces = Array.from({ length: length / 2 }, (_, i) => bytes.readUInt16LE(start + 2 * i));
    expect(new Set(faces).size, `${id}: no triangle twice`).toBe(faces.length);
    expect(3 * faces.length).toBe(header.counts.slice(1).reduce((sum: number, size: number) => sum + size, 0));
    const needs = [header.rig, header.prop, header.stationary, ...(header.pieces ?? []).map(([name]: [string]) => name), ...(header.rigid ?? [])];
    for (const name of [`clip-${clip}`, ...needs.filter(Boolean)]) expect(names.has(`${name}.bin`), `${id}: ${name}`).toBe(true);
  }
});

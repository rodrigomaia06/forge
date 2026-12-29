import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import { expect, test } from '@playwright/test';

// The packed files are read here as text and bytes: exercise3d.ts requires binaries only Metro can load.
const json = (path: string) => JSON.parse(readFileSync(resolve(path), 'utf8'));
const FOLDER = 'assets/exercise3d';

interface Packed {
  clip: string;
  muscles: string[];
  files: string[];
  hint: string;
  view: { center: number[]; angle: number; height: number; tall: number; at: number; turn: number[]; aspect: number };
}
const exercises = Object.entries(json('src/data/exercise3dClips.json') as Record<string, Packed>);
const map = json('scripts/exercise-3d-clips.json') as Record<string, string>;
const catalogue = new Map(
  (
    json('src/data/catalog/forge_exercise_catalog_v3_flat.json') as {
      exercises: { id: string; primaryMuscle: string; secondaryMuscles?: string[]; workoutTypeIds: string[] }[];
    }
  ).exercises.map(({ id, primaryMuscle, secondaryMuscles = [], workoutTypeIds }) => [
    id,
    { muscles: [primaryMuscle, ...secondaryMuscles].map((muscle) => muscle.replace(/[^a-z]/g, '')), workoutTypeIds },
  ]),
);
/** Catalogue muscles that are no place on the body. */
const NO_AREA = ['cardiovascular', 'fullbody'];

function header(name: string) {
  const bytes = inflateSync(readFileSync(resolve(FOLDER, `${name}.bin`)));
  return JSON.parse(bytes.toString('utf8', 4, 4 + bytes.readUInt32LE(0)));
}

test('every mapped exercise is packed, colours the muscles its legend names, and ships every file it plays', () => {
  expect(exercises.map(([id]) => id)).toEqual(Object.keys(map).sort());
  const bundled = readFileSync(resolve('src/data/exercise3d.ts'), 'utf8');
  const zones = Object.keys(header('body').zones);
  for (const [id, { clip, muscles, files, view, hint }] of exercises) {
    expect(clip, id).toBe(map[id]);
    expect(muscles, `${id} colours the muscles its legend names`).toEqual(
      catalogue.get(id)?.muscles.filter((muscle) => !NO_AREA.includes(muscle)),
    );
    expect(zones, id).toEqual(expect.arrayContaining(muscles));
    const { rig, prop, stationary, pieces = [], rigid = [], frames } = header(`clip-${clip}`);
    const needs = [rig, prop, stationary, ...pieces.map(([name]: [string]) => name), ...rigid];
    expect(new Set(files), id).toEqual(new Set(needs.filter(Boolean)));
    expect(view.at, id).toBeLessThan(frames);
    expect([...view.center, view.angle, view.height, view.tall, ...view.turn].every(Number.isFinite), id).toBe(true);
    expect(view.aspect, id).toBeGreaterThanOrEqual(1.2);
    expect(view.aspect, id).toBeLessThanOrEqual(1.7);
    expect(hint, id).toMatch(/^(top|bottom)-(left|right)$/);
    for (const name of [`clip-${clip}.bin`, `still-${id}.webp`, ...files.map((file) => `${file}.bin`)]) {
      expect(bundled, id).toContain(`require('../../${FOLDER}/${name}')`);
      expect(existsSync(resolve(FOLDER, name)), name).toBe(true);
    }
  }
  for (const name of readdirSync(resolve(FOLDER)).filter((file) => /\.(bin|webp)$/.test(file))) {
    expect(bundled, `${name} is used`).toContain(`/${name}'`);
  }
});

test('the openings chosen by hand belong to packed exercises', () => {
  for (const id of Object.keys(json('scripts/exercise-3d-openings.json'))) expect(map[id], id).toBeDefined();
});

test('cables are middle grey, which reads on the light card and on the dark one', () => {
  for (const [id, { clip }] of exercises) {
    for (const [shape, width, , colour] of (header(`clip-${clip}`).parts ?? []) as number[][]) {
      if (shape === 0 && width <= 0.012) expect([0x1f2328, 0x2b2f36], id).not.toContain(colour);
    }
  }
  // The part of the cable that never moves is in the machine's own file.
  const { stationary } = header(`clip-${map['lat-pulldown']}`);
  expect(header(stationary).colors).toContain(0x8b939a);
});

test('every strength exercise has an animation, except a stomach vacuum', () => {
  const without = [...catalogue].filter(([id, { workoutTypeIds }]) => workoutTypeIds.includes('strength') && !map[id]);
  // The belly draws in while the skeleton stands still, and the model moves only with its skeleton.
  expect(without.map(([id]) => id)).toEqual(['kinetic-stomach-vacuum']);
});

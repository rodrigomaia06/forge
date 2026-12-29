// Reads everything an exercise animation needs at once, so that one message carries it to the web view.
import { exercise3dFiles, type Exercise3d } from './exercise3d';
import { readExercise3dFile } from './readExercise3dFile';

/** The bytes of each file by its name, or their base64 on iOS and Android. */
export type Exercise3dData = Record<string, ArrayBuffer | string>;

/** The body and the skin picture, about half a megabyte that every animation uses, stay in memory once read. */
const kept = new Map<string, Promise<ArrayBuffer | string>>();

function read(name: string) {
  const source = exercise3dFiles[name];
  if (!source) return Promise.reject(new Error(`No packed 3D file "${name}"`));
  const file = kept.get(name) ?? readExercise3dFile(source());
  if (/^(body|skin)/.test(name)) {
    kept.set(name, file);
    file.catch(() => kept.delete(name));
  }
  return file;
}

export async function readExercise3d({ clip, files }: Exercise3d): Promise<Exercise3dData> {
  const names = ['body.bin', 'skin.webp', `clip-${clip}.bin`, ...files.map((name) => `${name}.bin`)];
  return Object.fromEntries(
    await Promise.all(names.map(async (name) => [name, await read(name)] as const)),
  );
}

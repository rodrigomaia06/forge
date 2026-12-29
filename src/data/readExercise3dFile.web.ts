import { Asset } from 'expo-asset';

import { exercise3dFiles } from './exercise3d';

export async function readExercise3dFile(name: string): Promise<ArrayBuffer | string> {
  const source = exercise3dFiles[name];
  if (source === undefined) throw new Error(`No packed 3D file "${name}"`);
  const response = await fetch(Asset.fromModule(source).uri);
  if (!response.ok) throw new Error(`${response.status} for "${name}"`);
  return response.arrayBuffer();
}

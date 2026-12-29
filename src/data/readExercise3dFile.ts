import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

import { exercise3dFiles } from './exercise3d';

/** A packed 3D file as base64: only text crosses the bridge to the web view that draws it. */
export async function readExercise3dFile(name: string): Promise<ArrayBuffer | string> {
  const source = exercise3dFiles[name];
  if (source === undefined) throw new Error(`No packed 3D file "${name}"`);
  const asset = await Asset.fromModule(source).downloadAsync();
  if (!asset.localUri) throw new Error(`Could not read the packed 3D file "${name}"`);
  return new File(asset.localUri).base64();
}

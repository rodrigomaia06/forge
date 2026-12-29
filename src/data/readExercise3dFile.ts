import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

/** A bundled file as base64: only text crosses the bridge to the web view that draws it. */
export async function readExercise3dFile(source: number): Promise<ArrayBuffer | string> {
  const asset = await Asset.fromModule(source).downloadAsync();
  if (!asset.localUri) throw new Error(`Could not read "${asset.name}"`);
  return new File(asset.localUri).base64();
}

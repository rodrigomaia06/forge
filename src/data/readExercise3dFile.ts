import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

/** A bundled file as base64: only text crosses the bridge to the web view that draws it. */
export async function readExercise3dFile(source: number): Promise<ArrayBuffer | string> {
  // An Android release gives a bundled picture as a resource name, which only an Image can open. Without its size it is
  // copied to a file, like any other asset.
  const { name, type, hash, uri } = Asset.fromModule(source);
  const asset = await new Asset({ name, type, hash, uri }).downloadAsync();
  if (!asset.localUri) throw new Error(`Could not read "${asset.name}"`);
  return new File(asset.localUri).base64();
}

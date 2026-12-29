import { Asset } from 'expo-asset';

export async function readExercise3dFile(source: number): Promise<ArrayBuffer | string> {
  const { uri, name } = Asset.fromModule(source);
  const response = await fetch(uri);
  if (!response.ok) throw new Error(`${response.status} for "${name}"`);
  return response.arrayBuffer();
}

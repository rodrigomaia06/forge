import type { StriveSnapshot } from './striveImport';
import { currentTranslate } from '../i18n/translate';

export async function pickStriveBackup(): Promise<{
  name: string;
  snapshot: StriveSnapshot;
} | null> {
  throw new Error(currentTranslate()('dataTransfer.striveNativeOnly'));
}

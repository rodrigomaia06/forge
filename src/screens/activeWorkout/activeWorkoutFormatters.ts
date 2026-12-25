import { formatDurationValue } from '../../components/ui';

export function formatElapsed(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  if (hours > 0)
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

/** The one MM:SS rest format (shared with the pickers). */
export const formatRest = formatDurationValue;

export function formatRestDisplay(seconds: number): string {
  return seconds < 0 ? `+${formatRest(seconds)}` : formatRest(seconds);
}

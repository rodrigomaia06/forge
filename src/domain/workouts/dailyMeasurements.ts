import type { DailyMeasurementEntry } from '../../types';

export function upsertDailyMeasurement(
  entries: DailyMeasurementEntry[],
  definitionId: string,
  date: string,
  value: number,
): DailyMeasurementEntry[] {
  const existing = entries.find((entry) => entry.definitionId === definitionId && entry.date === date);
  return existing
    ? entries.map((entry) => entry.id === existing.id ? { ...entry, value } : entry)
    : [...entries, { id: `measurement-${definitionId}-${date}`, definitionId, date, value }];
}

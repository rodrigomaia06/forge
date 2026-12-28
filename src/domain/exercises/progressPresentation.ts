import type { UnitsPreference } from '../../types';
import { currentTranslate } from '../../i18n/translate';
import type { ProgressMetric } from './progress';
import {
  displayMeasurementText,
  displayMeasurementUnit,
  formatDuration,
  shortDistancePerKm,
} from './tracking';

export function formatProgressValue(
  metric: ProgressMetric,
  value: number,
  units: UnitsPreference,
  shortDistance = false,
): string {
  const imperial = units === 'imperial';
  if (metric === 'load' || metric === 'volume') {
    const load = `${Number((value * (imperial ? 2.2046226218 : 1)).toFixed(1))} ${imperial ? 'lb' : 'kg'}`;
    return metric === 'volume' ? currentTranslate()('exercises.volumeValue', { value: load }) : load;
  }
  // Short distances total in m or yd (3 x 25 m is 75 m, not 0.08 km).
  if (metric === 'distance' && shortDistance)
    return `${displayMeasurementText(String(value), 'distance', units, true, true)} ${displayMeasurementUnit('distance', units, true)}`;
  if (metric === 'distance')
    return `${Number((value * (imperial ? 0.6213711922 : 1)).toFixed(2))} ${imperial ? 'mi' : 'km'}`;
  if (metric === 'pace')
    return `${formatDuration(Math.round(value * (imperial ? 1.609344 : 1)))}/${imperial ? 'mi' : 'km'}`;
  if (metric === 'longest-duration' || metric === 'total-duration')
    return formatDuration(Math.round(value));
  return currentTranslate()('exercises.repsValue', { value });
}

/**
 * Factor from the stored value (kg, km, s/km) to the unit the point labels use.
 * The chart axis has no unit label, so it plots values already multiplied by this.
 */
export function progressAxisScale(metric: ProgressMetric, units: UnitsPreference, shortDistance = false): number {
  const imperial = units === 'imperial';
  if (metric === 'distance' && shortDistance) return shortDistancePerKm(units);
  if (!imperial) return 1;
  if (metric === 'load' || metric === 'volume') return 2.2046226218;
  if (metric === 'distance') return 0.6213711922;
  if (metric === 'pace') return 1.609344;
  return 1;
}

/**
 * Numbers as people read and type them, in the formatting locale. Stored values, exports and backups keep the
 * plain dot form; only call these where text is shown or typed.
 */
import type { UnitsPreference } from '../types';
import { formattingLocale } from './dateFormatters';

export function formatNumber(value: number, maximumFractionDigits = 3, minimumFractionDigits = 0): string {
  return value.toLocaleString(formattingLocale(), { maximumFractionDigits, minimumFractionDigits });
}

/** `31.6%`, with the space some languages put before the sign. */
export function formatPercent(value: number): string {
  return (value / 100).toLocaleString(formattingLocale(), { style: 'percent', maximumFractionDigits: 1 });
}

/** A value and its unit, never split across lines. */
export function withUnit(value: string, unit: string): string {
  return `${value}\u00a0${unit}`;
}

export function formatVolume(kg: number, units: UnitsPreference = 'metric'): string {
  const scale = units === 'imperial' ? 2.2046226218 : 1;
  return withUnit(formatNumber(Math.round(kg * scale), 0), units === 'imperial' ? 'lb' : 'kg');
}

/**
 * Localizes every number inside recorded text such as `12.5 km × 1:05:30` or `8–12`. Clock times stay as they
 * are, the typed decimals are kept, and a number stays on the line of its unit.
 */
export function localNumbers(text: string): string {
  return text
    .replace(/\d+(?::\d+)+|\d+(?:[.,]\d+)?/g, (token) => {
      if (token.includes(':')) return token;
      const decimals = Math.min(token.split(/[.,]/)[1]?.length ?? 0, 20);
      return formatNumber(Number(token.replace(',', '.')), decimals, decimals);
    })
    .replace(/(\d) (kg|lb|km|mi|m|yd)(?![\p{L}])/gu, '$1\u00a0$2');
}

function usesDecimalComma(): boolean {
  return formatNumber(1.5, 1).includes(',');
}

/** Text for an input: the locale's decimal comma, and never a grouping separator. Parsing accepts both. */
export function inputText(text: string): string {
  return usesDecimalComma() ? text.replace(/\./g, ',') : text;
}

/** A typed number as stored: a decimal comma, typed or put in the field by `inputText`, never reaches storage. */
export function storedEntryText(text: string): string {
  return /^\d*,\d*$/.test(text.trim()) ? text.replace(',', '.') : text;
}

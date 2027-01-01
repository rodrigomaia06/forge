/** The App Store listing (store/ios): Apple's length limits, keyword rules, and no mention of other apps or platforms. */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const METADATA = 'store/ios/metadata';
/** Characters, except keywords, which Apple counts here in UTF-8 bytes. */
const LIMITS = { name: 30, subtitle: 30, keywords: 100, promotional_text: 170, description: 4000 };
type Field = keyof typeof LIMITS;
const FIELDS = Object.keys(LIMITS) as Field[];
const FORBIDDEN = /android|google|hevy|strong app|fitnotes|strive/i;

const visible = (names: string[]) => names.filter((name) => !name.startsWith('.')).sort();
const read = (locale: string, field: Field) => readFileSync(resolve(METADATA, locale, `${field}.txt`), 'utf8');
const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const headlines = JSON.parse(readFileSync(resolve('store/ios/headlines.json'), 'utf8')) as Record<string, Record<string, string>>;
const locales = visible(readdirSync(resolve(METADATA)));

test('the listing and its headlines cover the same seven languages', () => {
  expect(locales).toEqual(['de-DE', 'en-US', 'es-ES', 'fr-FR', 'it', 'pt-PT', 'ru']);
  expect(Object.keys(headlines).sort()).toEqual(locales);
});

for (const locale of locales) {
  test(`${locale}: the five texts fit the App Store limits`, () => {
    expect(visible(readdirSync(resolve(METADATA, locale)))).toEqual(FIELDS.map((field) => `${field}.txt`).sort());
    for (const field of FIELDS) {
      const text = read(locale, field);
      expect(text.trim(), field).not.toBe('');
      expect(field === 'keywords' ? Buffer.byteLength(text) : [...text].length, field).toBeLessThanOrEqual(LIMITS[field]);
      if (field !== 'description') expect(text, `${field} is one line`).not.toMatch(/\n/);
    }
  });

  test(`${locale}: each keyword adds a new search word`, () => {
    const keywords = read(locale, 'keywords').split(',');
    const taken = words(`${read(locale, 'name')} ${read(locale, 'subtitle')}`);
    expect(new Set(keywords.map((keyword) => keyword.toLowerCase())).size).toBe(keywords.length);
    for (const keyword of keywords) {
      expect(keyword).toBe(keyword.trim());
      expect([...keyword].length, keyword).toBeGreaterThan(2);
      expect(taken, 'words already in the name or subtitle').not.toContain(keyword.toLowerCase());
    }
  });

  test(`${locale}: names no other app or platform`, () => {
    for (const field of FIELDS) expect(read(locale, field), field).not.toMatch(FORBIDDEN);
    for (const [slide, text] of Object.entries(headlines[locale])) expect(text, slide).not.toMatch(FORBIDDEN);
  });

  test(`${locale}: every slide has a headline of at most three lines`, () => {
    expect(Object.keys(headlines[locale])).toEqual(Object.keys(headlines['en-US']));
    for (const [slide, text] of Object.entries(headlines[locale])) {
      expect(text.trim(), slide).not.toBe('');
      expect(text.split('\n').length, slide).toBeLessThanOrEqual(3);
    }
  });
}

/** Text as list searches compare it: case and accents ignored, so "duracao" finds "duração". */
export const searchable = (value: string): string =>
  value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Exercise names, groups, variations and equipment in the exercise language, for display and search only.
 * Built-in exercises resolve by catalogue id; custom and unrecognised records keep their stored text. Never
 * write a result into storage, a snapshot, an export or anything compared as an identity: those stay English.
 */
import {
  catalogTaxonomies,
  exerciseCatalogById,
  taxonomyLabel,
  type ExerciseCatalogItem,
} from '../../data/exerciseCatalog';
import { exerciseTranslations } from '../../i18n/exercises';
import type { ExerciseTranslations } from '../../i18n/exercises/types';
import type { Language } from '../../i18n/languages';
import { translator } from '../../i18n/translate';
import type { ExerciseSnapshot } from '../../types';
import {
  formatCatalogVariation,
  formatExerciseMetadata,
  formatPickerPrimaryEquipment,
  visibleSnapshotParts,
} from './exercisePresentation';

/** Any workout, routine or import record that points at an exercise. */
export interface ExerciseReference {
  exerciseId?: string;
  exerciseSnapshot?: ExerciseSnapshot;
  name: string;
}
type CatalogReference = Pick<ExerciseCatalogItem, 'id' | 'name'> &
  Partial<Pick<ExerciseCatalogItem, 'group' | 'variation'>>;

export interface ExerciseText {
  language: Language;
  /** Name of a workout, routine or history exercise. */
  name(exercise: ExerciseReference): string;
  /** Name of a catalogue or custom exercise definition. */
  catalogName(item: CatalogReference): string;
  group(group: string): string;
  /** Equipment label or id, including a joined list such as "Dumbbell & Bench". */
  equipment(value: string): string;
  /** A whole variation or one facet value of a built-in exercise. */
  variation(value: string): string;
  /** The part of the variation the name does not already say. */
  variationDetail(item: CatalogReference): string | null;
  /** Variation and equipment line under a name in the live workout. */
  metadata(snapshot: ExerciseSnapshot | undefined): string | null;
  pickerEquipment(exercise: ExerciseCatalogItem, primaryEquipment: string): string;
}

const equipmentIds = new Map(
  catalogTaxonomies.equipment.flatMap((value) =>
    typeof value === 'string'
      ? []
      : [[value.id, value.id] as const, [value.label.toLowerCase(), value.id] as const],
  ),
);

/** "Barbell and weight plate": later items are lower-case, except German nouns, names and acronyms. */
function joinList(language: Language, items: string[]): string {
  if (items.length < 2) return items[0] ?? '';
  const rest = items.slice(1).map((item) => {
    if (language === 'de' || /^(Smith|T-|.\p{Lu})/u.test(item)) return item;
    // English labels capitalise every word, the other languages only the first.
    return language === 'en' ? item.toLowerCase() : item.charAt(0).toLocaleLowerCase(language) + item.slice(1);
  });
  const all = [items[0], ...rest];
  return translator(language)('common.listAnd', { first: all.slice(0, -1).join(', '), last: all[all.length - 1] });
}

const english: ExerciseText = {
  language: 'en',
  name: (exercise) => exercise.name,
  catalogName: (item) => item.name,
  group: (group) => group,
  equipment: (value) => joinList('en', value.split(' & ').map((item) => taxonomyLabel('equipment', item))),
  variation: (value) => value,
  variationDetail: (item) => formatCatalogVariation(item.name, item.variation),
  metadata: formatExerciseMetadata,
  pickerEquipment: formatPickerPrimaryEquipment,
};

function words(value: string): string[] {
  return (
    value
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

function translated(language: Language, table: ExerciseTranslations): ExerciseText {
  const equipmentPart = (value: string) => {
    const id = equipmentIds.get(value) ?? equipmentIds.get(value.trim().toLowerCase());
    return (id && table.equipment[id]) ?? value;
  };
  const equipment = (value: string) => joinList(language, value.split(' & ').map(equipmentPart));
  const group = (value: string) => table.groups[value] ?? value;
  const variation = (value: string) =>
    table.variations[value] ??
    value.split(' · ').map((part) => table.variations[part] ?? part).join(' · ');
  // Inside a sentence a modifier drops its chip capital. Untranslated names and acronyms keep it, and
  // German keeps it on nouns, so only its leading preposition or adjective is lowered.
  const midName = (label: string, original: string) => {
    if (!(original in table.variations) || /^(\p{Lu}{2}|Arnold|Copenha|Copenagh|Jefferson|Larsen|Meadows|Pallof|Pendlay|Scott|Smith|Zercher|Zottman)/u.test(label)) return label;
    if (language === 'de') return label.replace(/^(Mit|Ohne|Breit|Eng|Weit)(?![\p{L}])/u, (word) => word.toLowerCase());
    return label.charAt(0).toLocaleLowerCase(language) + label.slice(1);
  };
  const unlessInName = (name: string, value: string) => {
    const nameWords = new Set(words(name));
    return words(value).every((word) => nameWords.has(word)) ? null : value;
  };
  const nameFor = (id: string | undefined, item: Omit<CatalogReference, 'id'>): string => {
    const known = id ? table.names[id] : undefined;
    if (known) return known;
    // The picker composes these names itself from a group and modifiers, so no person typed them.
    if (
      id?.startsWith('custom-derived-') && item.group && item.variation &&
      item.name === `${item.variation.split(' · ').join(' ')} ${item.group}`
    ) {
      const modifiers = item.variation.split(' · ').map((part) => midName(variation(part), part));
      return `${group(item.group)} (${modifiers.join(', ')})`;
    }
    return item.name;
  };
  const catalogName = (item: CatalogReference) => nameFor(item.id, item);
  return {
    language,
    catalogName,
    name: (exercise) =>
      nameFor(exercise.exerciseId ?? exercise.exerciseSnapshot?.id, {
        name: exercise.name,
        group: exercise.exerciseSnapshot?.group,
        variation: exercise.exerciseSnapshot?.variation,
      }),
    group,
    equipment,
    variation,
    variationDetail: (item) => {
      const visible = formatCatalogVariation(item.name, item.variation);
      if (!visible || !item.variation || !exerciseCatalogById.has(item.id)) return visible;
      return unlessInName(catalogName(item), variation(item.variation));
    },
    metadata: (snapshot) => {
      const parts = visibleSnapshotParts(snapshot);
      if (!snapshot || !parts) return null;
      const builtIn = Boolean(snapshot.id && exerciseCatalogById.has(snapshot.id));
      const name = nameFor(snapshot.id, snapshot);
      const detail =
        parts.variation && builtIn && snapshot.variation
          ? unlessInName(name, variation(snapshot.variation))
          : parts.variation;
      const tool = parts.equipment ? unlessInName(name, equipment(parts.equipment)) : undefined;
      return [detail, tool].filter(Boolean).join(' · ') || null;
    },
    pickerEquipment: (exercise, primaryEquipment) =>
      exercise.trackingType === 'assisted-bodyweight'
        ? `${equipment(primaryEquipment)} · ${table.assisted}`
        : equipment(primaryEquipment),
  };
}

const texts = new Map<Language, ExerciseText>([['en', english]]);

/** One stable object per language, so it can be a hook dependency. */
export function exerciseText(language: Language): ExerciseText {
  const cached = texts.get(language);
  if (cached) return cached;
  const table = exerciseTranslations[language];
  const text = table ? translated(language, table) : english;
  texts.set(language, text);
  return text;
}

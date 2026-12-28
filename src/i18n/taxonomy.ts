/**
 * Interface-language labels for muscles, categories and workout types. Records store the English label or the
 * id, so both are accepted; anything a person typed is returned unchanged.
 */
import { en } from './en';
import type { Translate } from './translate';

type Kind = 'muscles' | 'categories' | 'workoutTypes';
const idsByLabel = Object.fromEntries(
  (['muscles', 'categories', 'workoutTypes'] as const).map((kind) => [
    kind,
    new Map(Object.entries(en[kind]).flatMap(([id, label]) => [[id, id], [label.toLowerCase(), id]])),
  ]),
) as Record<Kind, Map<string, string>>;

export function taxonomyText(t: Translate, kind: Kind, stored: string): string {
  const id = idsByLabel[kind].get(stored) ?? idsByLabel[kind].get(stored.trim().toLowerCase());
  return id ? (t as (key: string) => string)(`${kind}.${id}`) : stored;
}

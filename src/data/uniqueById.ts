/** Keep the first occurrence and preserve display order at every persistence boundary. */
export function uniqueById<T extends { id: string }>(items: readonly T[]): T[] {
  const ids = new Set<string>();
  return items.filter((item) => {
    if (ids.has(item.id)) return false;
    ids.add(item.id);
    return true;
  });
}

/**
 * Returns deleted items to their places in a list that may have changed since: each one goes after the
 * nearest item that stood before it, or before the nearest one that stood after it. `order` holds every id
 * before the delete. An item whose id is in the list again is left out, so what is there now wins.
 */
export function putBack<T extends { id: string }>(
  current: readonly T[],
  deleted: readonly T[],
  order: readonly string[],
): T[] {
  const present = new Set(current.map((item) => item.id));
  const waiting = new Map(deleted.map((item) => [item.id, item]));
  const first: T[] = [];
  const after = new Map<string, T[]>();
  let anchor: string | undefined;
  let firstSurvivor: string | undefined;
  for (const id of order) {
    if (present.has(id)) {
      anchor = id;
      firstSurvivor ??= id;
      continue;
    }
    const item = waiting.get(id);
    if (!item) continue;
    if (anchor === undefined) first.push(item);
    else after.set(anchor, [...(after.get(anchor) ?? []), item]);
  }
  const result = current.flatMap((item) => [
    ...(item.id === firstSurvivor ? first : []),
    item,
    ...(after.get(item.id) ?? []),
  ]);
  return firstSurvivor === undefined ? [...result, ...first] : result;
}

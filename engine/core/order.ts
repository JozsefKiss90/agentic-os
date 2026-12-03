// The ordering and counting helpers the routes share.

/** Two texts in code-point order, so the order never depends on the locale. */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Two items in the order of their ids. */
export function byId(a: { id: string }, b: { id: string }): number {
  return compareText(a.id, b.id);
}

/** One key for a pair of ids, whichever way round they come. */
export function pairKey(a: string, b: string): string {
  return compareText(a, b) <= 0 ? `${a}\0${b}` : `${b}\0${a}`;
}

/** A count of zero for each key. */
export function zeroCounts<K extends string>(keys: readonly K[]): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
}

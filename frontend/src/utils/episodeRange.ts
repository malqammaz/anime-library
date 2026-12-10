export const EPISODES_PER_PAGE = 50;
export function pageCount(total: number, size = EPISODES_PER_PAGE): number {
  if (!Number.isSafeInteger(total) || total < 0 || !Number.isSafeInteger(size) || size < 1)
    throw new RangeError('Invalid pagination');
  return Math.ceil(total / size);
}
export function pageSlice<T>(items: readonly T[], page: number, size = EPISODES_PER_PAGE): T[] {
  const count = pageCount(items.length, size);
  const index = Math.min(
    Math.max(0, Math.trunc(Number.isFinite(page) ? page : 0)),
    Math.max(0, count - 1),
  );
  return items.slice(index * size, (index + 1) * size);
}
export function newestOrder(episodes: readonly { addedOrder?: number }[]): number {
  return episodes.reduce((max, e) => Math.max(max, e.addedOrder || 0), 0);
}

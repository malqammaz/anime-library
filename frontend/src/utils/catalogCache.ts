import { normalizeLibrary } from '../../../library-data.js';
import type { Library } from '../types/library.ts';

import type { SeasonLinks } from './seasons.ts';

export interface CatalogSnapshot {
  seasons?: SeasonLinks;
  revision: number | null;
  document: Library;
}
export const catalogCacheKey = 'anime-library-catalog-v2';
export const legacyCatalogCacheKey = 'anime-library-v1';
export const catalogRefreshInterval = 60_000;
export function validRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
export function decodeCatalog(value: unknown): CatalogSnapshot {
  if (!value || typeof value !== 'object' || !('document' in value) || !('revision' in value) || !validRevision(value.revision)) throw new Error('Invalid catalog response');
  const seasons = 'seasons' in value && value.seasons && typeof value.seasons === 'object'
    ? value.seasons as SeasonLinks : undefined;
  return { revision: value.revision, document: normalizeLibrary(value.document), seasons };
}
export function readCatalogCache(storage: Pick<Storage, 'getItem'>): CatalogSnapshot | null {
  try {
    const cached = storage.getItem(catalogCacheKey);
    if (cached) return decodeCatalog(JSON.parse(cached));
  } catch { /* Try legacy cache. */ }
  try {
    const cached = storage.getItem(legacyCatalogCacheKey);
    if (cached) return { revision: null, document: normalizeLibrary(JSON.parse(cached)) };
  } catch { /* Start empty. */ }
  return null;
}
export function writeCatalogCache(storage: Pick<Storage, 'setItem'>, snapshot: CatalogSnapshot) {
  try { storage.setItem(catalogCacheKey, JSON.stringify(snapshot)); } catch { /* Cache is optional. */ }
}
export function rpcStatus(error: unknown): number | undefined {
  return error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' ? error.status : undefined;
}

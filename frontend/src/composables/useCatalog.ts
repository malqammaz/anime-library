import { combineSeasons } from '../utils/seasons.ts';
import { ref, shallowRef } from 'vue';
import { createCatalogDatabase } from '../../../catalog-database.js';
import { catalogRefreshInterval, decodeCatalog, readCatalogCache, writeCatalogCache, validRevision, rpcStatus } from '../utils/catalogCache.ts';
import type { Library } from '../types/library.ts';

export function useCatalog() {
  let cached: ReturnType<typeof readCatalogCache> = null;
  try { cached = readCatalogCache(localStorage); } catch { /* Storage may be disabled. */ }
  const seasons = shallowRef<Library>(cached?.document ?? { anime: [] });
  const library = shallowRef<Library>(cached ? combineSeasons(cached.document, cached.seasons) : { anime: [] });
  const loading = ref(!cached);
  const catalogError = ref('');
  const database = createCatalogDatabase();
  let active: Promise<void> | undefined;
  let lastRefresh = 0;
  let revisionAvailable = true;
  async function load(force = false): Promise<void> {
    if (active) return active;
    if (!force && lastRefresh && Date.now() - lastRefresh < catalogRefreshInterval) return;
    loading.value = !cached;
    active = (async () => {
      try {
        if (!force && revisionAvailable && cached?.revision != null) {
          try {
            const revision = await database.revision();
            if (validRevision(revision) && revision === cached.revision) {
              lastRefresh = Date.now();
              catalogError.value = '';
              return;
            }
          } catch (error) {
            if (rpcStatus(error) === 404) revisionAvailable = false;
            else throw error;
          }
        }
        const response = await database.load();
        if (force || !cached || !response || typeof response !== 'object' || !('revision' in response) || response.revision !== cached.revision) {
          const next = decodeCatalog(response);
          cached = next;
          seasons.value = next.document;
          library.value = combineSeasons(next.document, next.seasons);
          try { writeCatalogCache(localStorage, next); } catch { /* Storage is optional. */ }
        }
        lastRefresh = Date.now();
        catalogError.value = '';
      } catch {
        catalogError.value = 'تعذّر تحميل أحدث نسخة من المكتبة.';
      } finally { loading.value = false; }
    })().finally(() => { active = undefined; });
    return active;
  }
  return { seasons, library, loading, catalogError, load };
}

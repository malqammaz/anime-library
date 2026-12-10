import { ref, shallowRef } from 'vue';
import { createCatalogDatabase } from '../../../catalog-database.js';
import { normalizeLibrary } from '../../../library-data.js';

export function useCatalog() {
  const cacheKey = 'anime-library-v1';
  const library = shallowRef({ anime: [] });
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) library.value = normalizeLibrary(JSON.parse(cached));
  } catch {}
  const loading = ref(true);
  const catalogError = ref('');
  let active;
  async function load() {
    if (active) return active;
    loading.value = true;
    active = (async () => {
    try {
      const record = await createCatalogDatabase().load();
      library.value = normalizeLibrary(record?.document);
      catalogError.value = '';
      try {
        localStorage.setItem(cacheKey, JSON.stringify(library.value));
      } catch {}
    } catch {
      catalogError.value = 'تعذّر تحميل أحدث نسخة من المكتبة.';
    } finally {
      loading.value = false;
    }
    })().finally(() => { active = undefined; });
    return active;
  }
  return { library, loading, catalogError, load };
}

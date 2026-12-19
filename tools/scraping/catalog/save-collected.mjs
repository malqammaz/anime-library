import { loadWorkflowCatalog } from './catalog-database.mjs';
import { mergeCollected } from './library-merge.mjs';
export async function saveCollected(collected, database, applyChanges) {
  for (let attempt = 0; attempt < 3; attempt++) {
    // Re-read immediately before writing so phone edits and new entries survive.
    const { document: latest, revision } = await loadWorkflowCatalog(database);
    const merged = mergeCollected(latest, collected);
    applyChanges?.(merged.library);
    if (JSON.stringify(latest) === JSON.stringify(merged.library))
      return { unchanged: true, ...merged.counts };
    try {
      await database.save(merged.library, revision);
      return { unchanged: false, ...merged.counts };
    } catch (error) {
      if (error.status !== 409 || attempt === 2)
        throw new Error('Catalog database write failed: ' + error.message, { cause: error });
    }
  }
}

import { shallowRef } from 'vue';
import { pendingProgress, mergeProgress } from '../player/progressOutbox.js';
import { flushPendingProgress, loadProgressSummary } from '../player/episodeProgress.js';
import { cacheProgress, readCachedProgress } from '../player/progressSummary.js';

export function useProgressSummary() {
  const records = shallowRef(mergeProgress(readCachedProgress(), pendingProgress()));
  let generation = 0,
    active,
    lastRefresh = 0;
  async function refresh(force = false) {
    if (active) {
      if (force) await active;
      else return active;
    }
    if (!force && Date.now() - lastRefresh < 30000) return;
    const token = ++generation;
    active = (async () => {
      try {
        const data = await loadProgressSummary();
        if (token !== generation) return;
        lastRefresh = Date.now();
        records.value = mergeProgress(data, pendingProgress());
        cacheProgress(records.value);
      } catch {
        // Older deployments still support saving/resuming; use local display metadata.
        void flushPendingProgress();
        if (token === generation)
          records.value = mergeProgress(
            { ...readCachedProgress(), ...records.value },
            pendingProgress(),
          );
      }
    })().finally(() => {
      active = undefined;
    });
    return active;
  }
  function receive(key, record) {
    if (typeof key !== 'string' || !record || !Number.isFinite(record.position_seconds)) return;
    generation++;
    records.value = { ...records.value, [key]: record };
    cacheProgress(records.value);
  }
  return { records, refresh, receive };
}

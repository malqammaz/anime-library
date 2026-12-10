import {shallowRef} from 'vue';
import {loadProgressSummary} from '../player/episodeProgress.js';
import {cacheProgress, readCachedProgress} from '../player/progressSummary.js';

export function useProgressSummary() {
  const records = shallowRef(readCachedProgress());
  let generation = 0;
  async function refresh() {
    const token = ++generation;
    try {
      const data = await loadProgressSummary();
      if (token !== generation) return;
      records.value = data;
      cacheProgress(data);
    } catch {
      // Older deployments still support saving/resuming; use local display metadata.
      if (token === generation) records.value = {...readCachedProgress(), ...records.value};
    }
  }
  function receive(key, record) {
    if (typeof key !== 'string' || !record || !Number.isFinite(record.position_seconds)) return;
    generation++;
    records.value = {...records.value, [key]: record};
    cacheProgress(records.value);
  }
  return {records, refresh, receive};
}

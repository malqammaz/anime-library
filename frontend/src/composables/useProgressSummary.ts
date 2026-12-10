import type { PlaybackRecord } from '../types/library.ts';
import { shallowRef } from 'vue';
import { pendingProgress, mergeProgress } from '../player/progressOutbox.ts';
import { flushPendingProgress, loadProgressSummary } from '../player/episodeProgress.ts';
import { cacheProgress, readCachedProgress } from '../player/progressSummary.ts';

export function useProgressSummary() {
  const records = shallowRef(mergeProgress(readCachedProgress(), pendingProgress()));
  let generation = 0,
    active: Promise<void> | undefined,
    lastRefresh = 0;
  async function refresh(force = false) {
    if (active) {
      return active;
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
  function receive(key: string, record: PlaybackRecord) {
    if (typeof key !== 'string' || !record || !Number.isFinite(record.position_seconds)) return;
    generation++;
    records.value = { ...records.value, [key]: record };
    cacheProgress(records.value);
  }
  return { records, refresh, receive };
}

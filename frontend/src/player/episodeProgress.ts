import { decodeProgressRecords } from '../utils/playbackRecords.ts';
import type { Anime, Episode, PlaybackRecord } from '../types/library.ts';
import { rpcStatus } from '../utils/catalogCache.ts';
type KeyShow = Pick<Anime, 'catalogId' | 'title'>;
type KeyEpisode = Pick<Episode, 'number' | 'origin'>;
interface ProgressState { key: string; record: PlaybackRecord | null; saved: PlaybackRecord | null; saving?: boolean }
import { callRpc } from '../../../supabase-client.js';
import {
  pendingProgress,
  queueProgress,
  acknowledgeProgress,
  mergeProgress,
} from './progressOutbox.ts';
export function progressKey(show: KeyShow, episode: KeyEpisode, fallback: (show: KeyShow, episode: KeyEpisode) => string): string {
  if (episode.origin) return JSON.stringify([episode.origin.catalogId, String(episode.origin.number)]);
  return show.catalogId
    ? JSON.stringify([String(show.catalogId), String(episode.number)])
    : fallback(show, episode);
}
const request = (name: string, body: Record<string, unknown>, write = false) =>
  callRpc(name, body, { timeout: write ? 10000 : 2500, keepalive: write });
let detailsAvailable = true;
async function write(key: string, record: PlaybackRecord) {
  if (detailsAvailable && record.duration_seconds)
    try {
      return await request(
        'save_episode_progress_details',
        { episode: key, seconds: record.position_seconds, duration: record.duration_seconds },
        true,
      );
    } catch (error) {
      if (rpcStatus(error) !== 404) throw error;
      detailsAvailable = false;
    }
  return request(
    'public_episode_progress',
    { episode: key, seconds: record.position_seconds },
    true,
  );
}
const locks = new Map<string, Promise<void>>();
const same = (a: PlaybackRecord | undefined, b: PlaybackRecord | undefined) =>
  a &&
  b &&
  a.updated_at === b.updated_at &&
  a.position_seconds === b.position_seconds &&
  a.duration_seconds === b.duration_seconds;
async function persist(key: string, record: PlaybackRecord): Promise<void> {
  const run = async () => {
    const pending = pendingProgress()[key];
    if (!same(pending, record)) return;
    await write(key, record);
    acknowledgeProgress(key, record);
  };
  if (typeof globalThis.navigator?.locks?.request === 'function')
    return navigator.locks.request('anime-library-progress:' + key, run);
  const job = (locks.get(key) || Promise.resolve()).catch(() => {}).then(run);
  locks.set(key, job);
  try {
    return await job;
  } finally {
    if (locks.get(key) === job) locks.delete(key);
  }
}
let draining: Promise<void> | undefined;
export async function flushPendingProgress() {
  if (draining) return draining;
  draining = (async () => {
    for (const [key, record] of Object.entries(pendingProgress())) {
      if (!record || !Number.isFinite(record.position_seconds)) continue;
      try {
        await persist(key, record);
      } catch {
        /* retain for retry */
      }
    }
  })().finally(() => {
    draining = undefined;
  });
  return draining;
}
export async function loadProgressSummary() {
  const value = await request('public_episode_progress_summary', {});
  const merged = mergeProgress(decodeProgressRecords(value), pendingProgress());
  void flushPendingProgress();
  return merged;
}
export function createEpisodeProgress(onSaved: (key: string, record: PlaybackRecord) => void = () => {}) {
  let current: ProgressState | undefined;
  async function flush(state: ProgressState | undefined) {
    if (!state || state.saving || !state.record || state.record === state.saved) return;
    const record = state.record;
    state.saving = true;
    let success = false;
    try {
      await persist(state.key, record);
      state.saved = record;
      success = true;
    } catch {
      /* persisted locally */
    } finally {
      state.saving = false;
    }
    if (success && state.record !== record) void flush(state);
  }
  return {
    async open(key: string | null | undefined): Promise<number> {
      const state: ProgressState | undefined = key ? { key, record: null, saved: null } : undefined;
      current = state;
      if (!state) return 0;
      const pending = pendingProgress()[state.key];
      try {
        const value = await request('public_episode_progress', { episode: state.key });
        return pending
          ? pending.position_seconds
          : typeof value === 'number' && Number.isInteger(value) && value >= 0
            ? value
            : 0;
      } catch {
        try {
          const cached = JSON.parse(localStorage.getItem('anime-library-progress-v1') || '{}');
          return pending?.position_seconds ?? cached[state.key]?.position_seconds ?? 0;
        } catch {
          return pending?.position_seconds ?? 0;
        }
      }
    },
    save(seconds: number, duration: number) {
      if (!current || !Number.isFinite(seconds)) return;
      const position_seconds = Math.max(0, Math.min(86400, Math.floor(seconds)));
      const duration_seconds =
        Number.isFinite(duration) && duration > 0
          ? Math.max(1, Math.min(86400, Math.ceil(duration)))
          : current.record?.duration_seconds || null;
      if (
        current.record?.position_seconds === position_seconds &&
        current.record?.duration_seconds === duration_seconds
      ) {
        void flush(current);
        return;
      }
      const record = { position_seconds, duration_seconds, updated_at: new Date().toISOString() };
      current.record = record;
      queueProgress(current.key, record);
      onSaved(current.key, record);
      void flush(current);
    },
    retry() {
      void flushPendingProgress();
      if (current) void flush(current);
    },
  };
}

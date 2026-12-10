import { callRpc } from '../../../supabase-client.js';
import {
  pendingProgress,
  queueProgress,
  acknowledgeProgress,
  mergeProgress,
} from './progressOutbox.js';
export function progressKey(show, episode, fallback) {
  return show.catalogId
    ? JSON.stringify([String(show.catalogId), String(episode.number)])
    : fallback(show, episode);
}
const request = (name, body, write = false) =>
  callRpc(name, body, { timeout: write ? 10000 : 2500, keepalive: write });
let detailsAvailable = true;
async function write(key, record) {
  if (detailsAvailable && record.duration_seconds)
    try {
      return await request(
        'save_episode_progress_details',
        { episode: key, seconds: record.position_seconds, duration: record.duration_seconds },
        true,
      );
    } catch (error) {
      if (error.status !== 404) throw error;
      detailsAvailable = false;
    }
  return request(
    'public_episode_progress',
    { episode: key, seconds: record.position_seconds },
    true,
  );
}
const locks = new Map();
const same = (a, b) =>
  a &&
  b &&
  a.updated_at === b.updated_at &&
  a.position_seconds === b.position_seconds &&
  a.duration_seconds === b.duration_seconds;
async function persist(key, record) {
  const run = async () => {
    const pending = pendingProgress()[key];
    if (!same(pending, record)) return;
    await write(key, record);
    acknowledgeProgress(key, record);
  };
  if (globalThis.navigator?.locks?.request)
    return navigator.locks.request('anime-library-progress:' + key, run);
  const job = (locks.get(key) || Promise.resolve()).catch(() => {}).then(run);
  locks.set(key, job);
  try {
    return await job;
  } finally {
    if (locks.get(key) === job) locks.delete(key);
  }
}
let draining;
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
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid playback summary');
  const merged = mergeProgress(value, pendingProgress());
  void flushPendingProgress();
  return merged;
}
export function createEpisodeProgress(onSaved = () => {}) {
  let current;
  async function flush(state) {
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
    async open(key) {
      const state = key ? { key, record: null, saved: null } : undefined;
      current = state;
      if (!state) return 0;
      const pending = pendingProgress()[key];
      try {
        const value = await request('public_episode_progress', { episode: key });
        return pending
          ? pending.position_seconds
          : Number.isInteger(value) && value >= 0
            ? value
            : 0;
      } catch {
        try {
          const cached = JSON.parse(localStorage.getItem('anime-library-progress-v1') || '{}');
          return pending?.position_seconds ?? cached[key]?.position_seconds ?? 0;
        } catch {
          return pending?.position_seconds ?? 0;
        }
      }
    },
    save(seconds, duration) {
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
      if (current) void flush(current);
    },
  };
}

import { callRpc } from '../../../supabase-client.js';

export const defaults = Object.freeze({
  autoAdvance: true,
  countdown: 10,
  volume: 1,
  muted: false,
  speed: 1,
  layout: 'list',
  favorites: [],
  dismissed: [],
  segments: {},
});
export const preferenceKey = 'anime-library-preferences-v3';
export const speeds = [0.75, 1, 1.25, 1.5, 2];
const clamp = (n, min, max, fallback) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
export function normalizePreferences(input = {}) {
  if (!input || typeof input !== 'object') input = {};
  const strings = (x) =>
    Array.isArray(x) ? [...new Set(x.filter((s) => typeof s === 'string'))] : [];
  const segments = Object.create(null);
  if (input.segments && typeof input.segments === 'object' && !Array.isArray(input.segments))
    for (const [key, value] of Object.entries(input.segments)) {
      if (!Array.isArray(value)) continue;
      segments[key] = value
        .filter(
          (v) =>
            v &&
            ['intro', 'outro'].includes(v.kind) &&
            Number.isFinite(v.start) &&
            Number.isFinite(v.end) &&
            v.start >= 0 &&
            v.end > v.start &&
            v.end <= 86400,
        )
        .slice(0, 2);
    }
  return {
    autoAdvance: input.autoAdvance !== false,
    countdown: Math.round(clamp(input.countdown, 5, 30, 10)),
    volume: clamp(input.volume, 0, 1, 1),
    muted: input.muted === true,
    speed: speeds.includes(input.speed) ? input.speed : 1,
    layout: input.layout === 'grid' ? 'grid' : 'list',
    favorites: strings(input.favorites),
    dismissed: strings(input.dismissed),
    segments,
  };
}
// A single shared library, with an optimistic device cache and retry outbox.
export const sharedPreferenceKey = 'anime-library-shared-preferences-v3';
const eventName = 'anime-library-preferences-changed';
const listFields = ['favorites', 'dismissed'];
const scalarFields = ['autoAdvance', 'countdown', 'volume', 'muted', 'speed', 'layout'];
let fallback;
let active;
let retryTimer;
function readState() {
  try {
    const raw = JSON.parse(localStorage.getItem(sharedPreferenceKey) || 'null');
    if (raw && Array.isArray(raw.pending)) return raw;
  } catch {}
  if (fallback) return fallback;
  let base = {};
  try { base = JSON.parse(localStorage.getItem(preferenceKey) || '{}'); } catch {}
  return { base: normalizePreferences(base), pending: [] };
}
function store(state) {
  fallback = state;
  try { localStorage.setItem(sharedPreferenceKey, JSON.stringify(state)); } catch {}
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(eventName));
}
export function applyPreferenceChanges(base, pending) {
  const value = normalizePreferences(base);
  for (const { change } of pending) {
    const { field, key, value: next } = change;
    if (listFields.includes(field)) {
      if (key === undefined) value[field] = next;
      else value[field] = next ? [...new Set([...value[field], key])] : value[field].filter(v => v !== key);
    } else if (field === 'segments') {
      if (next === null) delete value.segments[key];
      else value.segments[key] = next;
    } else if (scalarFields.includes(field)) value[field] = next;
  }
  return normalizePreferences(value);
}
export function preferenceChanges(previous, patch) {
  const next = normalizePreferences({ ...previous, ...patch });
  const changes = [];
  for (const field of scalarFields) {
    if (Object.hasOwn(patch, field) && previous[field] !== next[field])
      changes.push({ field, value: next[field] });
  }
  for (const field of listFields) {
    if (!Object.hasOwn(patch, field)) continue;
    for (const key of new Set([...previous[field], ...next[field]]))
      if (previous[field].includes(key) !== next[field].includes(key))
        changes.push({ field, key, value: next[field].includes(key) });
  }
  if (Object.hasOwn(patch, 'segments')) {
    for (const key of new Set([...Object.keys(previous.segments), ...Object.keys(next.segments)]))
      if (JSON.stringify(previous.segments[key]) !== JSON.stringify(next.segments[key]))
        changes.push({ field: 'segments', key, value: next.segments[key] ?? null });
  }
  return changes;
}
export function readPreferences() {
  const state = readState();
  return applyPreferenceChanges(state.base, state.pending);
}
function retry() {
  clearTimeout(retryTimer);
  if (typeof window !== 'undefined' && readState().pending.length)
    retryTimer = setTimeout(() => void syncPreferences(), 15000);
}
export function syncPreferences() {
  if (active) return active;
  clearTimeout(retryTimer);
  const run = async () => {
    try {
      // Apply only changed fields/items, never overwrite another device's entire settings.
      let updated = false;
      for (;;) {
        const first = readState().pending[0];
        if (!first) break;
        const remote = await callRpc('public_library_preferences', { change: first.change });
        const current = readState();
        store({ base: normalizePreferences(remote), pending: current.pending.filter(item => item.id !== first.id) });
        updated = true;
      }
      if (updated) return true; // A mutation already returned the authoritative shared settings.
      const remote = await callRpc('public_library_preferences', {});
      const current = readState();
      store({ base: normalizePreferences(remote), pending: current.pending });
      return true;
    } catch { return false; }
  };
  active = (globalThis.navigator?.locks?.request
    ? navigator.locks.request('anime-library-shared-preferences', run)
    : run()).finally(() => { active = undefined; retry(); });
  return active;
}
export function updatePreferences(patch) {
  const state = readState();
  const changes = preferenceChanges(applyPreferenceChanges(state.base, state.pending), patch);
  if (changes.length) {
    const pending = [...state.pending, ...changes.map(change => ({ id: globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random(), change }))];
    store({ ...state, pending });
    void syncPreferences();
  }
  return readPreferences();
}
export function subscribePreferences(listener) {
  const storage = event => { if (event.key === sharedPreferenceKey || event.key === null) listener(readPreferences()); };
  const local = () => listener(readPreferences());
  window.addEventListener('storage', storage);
  window.addEventListener(eventName, local);
  return () => { window.removeEventListener('storage', storage); window.removeEventListener(eventName, local); };
}
export const showKey = (show) => (show.catalogId ? 'id:' + show.catalogId : 'title:' + show.title);
export function toggleValue(values, key) {
  return values.includes(key) ? values.filter((v) => v !== key) : [...values, key];
}

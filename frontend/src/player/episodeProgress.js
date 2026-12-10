const rpcRoot = 'https://kkeccyhbpwevqfxpvuek.supabase.co/rest/v1/rpc/';
const apiKey = 'sb_publishable_zn3FKbm7i5U3qX4m399n2g_3W7Wc1xu';

export function progressKey(show, episode, fallback) {
  return show.catalogId
    ? JSON.stringify([String(show.catalogId), String(episode.number)])
    : fallback(show, episode);
}

async function rpc(name, body, write = false) {
  const response = await fetch(rpcRoot + name, {
    method: 'POST',
    headers: {apikey: apiKey, 'Content-Type': 'application/json'},
    body: JSON.stringify(body),
    keepalive: write,
    signal: AbortSignal.timeout(write ? 10000 : 7500),
  });
  if (!response.ok) throw Object.assign(new Error('Could not access playback progress'), {status:response.status});
  return response.json();
}

export async function loadProgressSummary() {
  const value = await rpc('public_episode_progress_summary', {});
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid playback summary');
  return value;
}

export function createEpisodeProgress(onSaved = () => {}) {
  let current;
  let detailsAvailable = true;
  async function write(key, seconds, duration) {
    if (detailsAvailable && duration) {
      try {
        return await rpc('save_episode_progress_details', {episode:key, seconds, duration}, true);
      } catch (error) {
        if (error.status !== 404) throw error;
        detailsAvailable = false;
      }
    }
    return rpc('public_episode_progress', {episode:key, seconds}, true);
  }

  async function flush(state) {
    if (!state || state.saving || state.position === undefined ||
      (state.position === state.saved && state.duration === state.savedDuration)) return;
    const position = state.position;
    const duration = state.duration;
    state.saving = true;
    let success = false;
    try {
      await write(state.key, position, duration);
      state.saved = position;
      state.savedDuration = duration;
      success = true;
      onSaved(state.key, {position_seconds:position, duration_seconds:duration || null, updated_at:new Date().toISOString()});
    } catch {
      // The next playback update can retry a failed save.
    } finally {
      state.saving = false;
    }
    if (success && (state.position !== position || state.duration !== duration)) void flush(state);
  }

  return {
    async open(key) {
      const state = key ? {key, saved:0, position:undefined, duration:null, savedDuration:null} : undefined;
      current = state;
      if (!state) return 0;
      try {
        const value = await rpc('public_episode_progress', {episode:key});
        state.saved = Number.isInteger(value) && value >= 0 ? value : 0;
        return state.saved;
      } catch {
        return 0;
      }
    },
    save(seconds, duration) {
      if (!current || !Number.isFinite(seconds)) return;
      current.position = Math.max(0, Math.min(86400, Math.floor(seconds)));
      if (Number.isFinite(duration) && duration > 0) current.duration = Math.max(1, Math.min(86400, Math.ceil(duration)));
      void flush(current);
    },
  };
}

const endpoint = 'https://kkeccyhbpwevqfxpvuek.supabase.co/rest/v1/rpc/public_episode_progress';
const apiKey = 'sb_publishable_zn3FKbm7i5U3qX4m399n2g_3W7Wc1xu';

export function progressKey(show, episode, fallback) {
  return show.catalogId
    ? JSON.stringify([show.catalogId, String(episode.number)])
    : fallback(show, episode);
}

async function request(episode, seconds) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {apikey: apiKey, 'Content-Type': 'application/json'},
    body: JSON.stringify({episode, seconds}),
    keepalive: seconds !== undefined,
    signal: AbortSignal.timeout(seconds === undefined ? 2500 : 10000),
  });
  if (!response.ok) throw new Error('Could not access playback progress');
  return response.json();
}

export function createEpisodeProgress() {
  let current;

  async function flush(state) {
    if (!state || state.saving || state.position === undefined || state.position === state.saved) return;
    const position = state.position;
    state.saving = true;
    try {
      await request(state.key, position);
      state.saved = position;
    } catch {
      // The next playback update can retry a failed save.
    } finally {
      state.saving = false;
    }
    if (state.saved === position && state.position !== position) void flush(state);
  }

  return {
    async open(key) {
      const state = key ? {key, saved: 0, position: undefined} : undefined;
      current = state;
      if (!state) return 0;
      try {
        const value = await request(key);
        state.saved = Number.isInteger(value) && value >= 0 ? value : 0;
        return state.saved;
      } catch {
        return 0;
      }
    },
    save(seconds) {
      if (!current || !Number.isFinite(seconds)) return;
      current.position = Math.max(0, Math.min(86400, Math.floor(seconds)));
      void flush(current);
    },
  };
}

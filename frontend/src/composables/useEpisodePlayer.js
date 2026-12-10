import {computed, nextTick, ref} from 'vue';
import {episodeKey} from '../../../watch-history.js';
import {episodeHref} from '../routing.js';

const assetPattern = /^https:\/\/github\.com\/malqammaz\/anime-library\/releases\/download\/episode-videos\/(episode-[a-f0-9]{64}\.(?:mp4|mkv|webm|mov|m4v|avi))$/;
export const assetOf = link => assetPattern.exec(link.url)?.[1];

export function useEpisodePlayer({anime, route, navigate, playerDialog, busy, watched, syncHistory}) {
  const dialog = computed(() => playerDialog.value?.dialog);
  const frame = computed(() => playerDialog.value?.frame);
  const idle = ref(false);
  const playerUrl = ref('');
  let playback;
  let returnFocus;

  function setPlayback(show, index, position) {
    playback = {show, index, position};
  }

  async function openPlayer(event, link) {
    const asset = assetOf(link);
    if (!asset || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    returnFocus = event.currentTarget;
    setPlayback(anime.value, route.value.ai, route.value.ei);
    idle.value = false;
    playerUrl.value = import.meta.env.BASE_URL + 'video-player.html?next=' + Number(Boolean(playback.show.episodes[playback.position + 1])) + '&asset=' + encodeURIComponent(asset);
    await nextTick();
    if (playback && !dialog.value.open) dialog.value.showModal();
  }

  function closePlayer() {
    playback = null;
    playerUrl.value = '';
    idle.value = false;
    if (returnFocus?.isConnected) returnFocus.focus();
  }

  function showControls() {
    frame.value?.contentWindow?.postMessage({type: 'show-player-controls'}, location.origin);
  }

  async function playerMessage(event) {
    if (event.origin !== location.origin || event.source !== frame.value?.contentWindow || !dialog.value?.open) return;
    const type = event.data?.type;
    if (type === 'player-controls-idle' || type === 'player-controls-active') {
      idle.value = type === 'player-controls-idle';
      return;
    }
    if (type !== 'next-episode-request' || !playback) return;
    const current = playback;
    const {show, index, position} = current;
    const next = show.episodes[position + 1];
    if (!next) return;
    const key = episodeKey(show, show.episodes[position]);
    const saved = !busy.value && (watched.value.has(key) || await syncHistory(key, true));
    if (playback !== current || !dialog.value.open) return;
    if (!saved) {
      event.source.postMessage({type: 'next-episode-error'}, location.origin);
      return;
    }
    const href = episodeHref(show, index, next, position + 1);
    const asset = next.links.map(assetOf).find(Boolean);
    if (!asset) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      if (playback === current) await navigate(href, false);
      return;
    }
    await navigate(href, true);
    if (playback !== current || !dialog.value.open) return;
    setPlayback(show, index, position + 1);
    event.source.postMessage({type: 'play-next-episode', asset, next: Boolean(show.episodes[position + 2])}, location.origin);
  }

  return {dialog, idle, playerUrl, openPlayer, closePlayer, showControls, playerMessage};
}

import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { episodeKey, isEpisodeWatched, watchIdentity } from '../../../watch-history.js';
import { episodeHref } from '../routing.js';
import { progressKey } from '../player/episodeProgress.js';

const assetPattern =
  /^https:\/\/github\.com\/malqammaz\/anime-library\/releases\/download\/episode-videos\/(episode-[a-f0-9]{64}\.(?:mp4|mkv|webm|mov|m4v|avi))$/;
const assetOf = (link) => assetPattern.exec(link.url)?.[1];

export function useEpisodePlayer({ anime, episode, route, busy, watched, syncHistory }) {
  const router = useRouter();
  const frame = ref(null);
  const playerUrl = ref('');
  let pendingEpisode;
  let advancing = false;

  watch(
    episode,
    (item) => {
      if (item && item === pendingEpisode) return;
      const asset = item?.links.map(assetOf).find(Boolean);
      const hasNext = Boolean(anime.value?.episodes[route.value.ei + 1]);
      playerUrl.value = asset
        ? import.meta.env.BASE_URL +
          'video-player.html?' +
          new URLSearchParams({
            asset,
            next: hasNext ? '1' : '0',
            progress: progressKey(anime.value, item, episodeKey),
            title: anime.value.title + ' · ' + item.title,
          })
        : '';
    },
    { immediate: true },
  );

  function configuration(show, item, index) {
    return {
      key: progressKey(show, item, episodeKey),
      alternatives: item.links.filter(l=>l.type==='media' || assetOf(l)).map(l=>l.url),
      segments: item.segments || [],
      thumbnails: item.timelineThumbnails || [],
      episodes: show.episodes.map((e, position) => ({
        position,
        title: e.title,
        current: position === index,
      })),
    };
  }
  async function navigate(show, ai, position, event) {
    const target = show.episodes[position];
    if (!target) return;
    const asset = target.links.map(assetOf).find(Boolean);
    if (asset) pendingEpisode = target;
    try {
      if (!asset && document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      await router.push(episodeHref(show, ai, target, position));
      if (asset && episode.value === target && event.source === frame.value?.contentWindow)
        event.source.postMessage(
          {
            type: 'play-next-episode',
            asset,
            next: Boolean(show.episodes[position + 1]),
            progress: progressKey(show, target, episodeKey),
            title: show.title + ' · ' + target.title,
            configuration: configuration(show, target, position),
          },
          location.origin,
        );
    } finally {
      pendingEpisode = undefined;
    }
  }
  async function playerMessage(event) {
    if (event.origin !== location.origin || event.source !== frame.value?.contentWindow) return;
    if (event.data?.type === 'player-ready' && episode.value) {
      event.source.postMessage(
        {
          type: 'player-configuration',
          ...configuration(anime.value, episode.value, route.value.ei),
        },
        location.origin,
      );
      return;
    }
    if (event.data?.type === 'episode-select-request' && !advancing) {
      const position = event.data.position;
      if (
        !Number.isInteger(position) ||
        position === route.value.ei ||
        !anime.value?.episodes[position]
      )
        return;
      advancing = true;
      try {
        await navigate(anime.value, route.value.ai, position, event);
      } finally {
        advancing = false;
      }
      return;
    }
    if (event.data?.type === 'episode-finished') {
      if (
        episode.value &&
        event.data.key === progressKey(anime.value, episode.value, episodeKey) &&
        !isEpisodeWatched(watched.value, anime.value, episode.value)
      )
        void syncHistory(watchIdentity(anime.value, episode.value), true);
      return;
    }
    if (event.data?.type !== 'next-episode-request' || advancing) return;
    const show = anime.value;
    const { ai, ei } = route.value;
    const current = episode.value;
    const next = show?.episodes[ei + 1];
    if (!current || !next) return;
    const identity = watchIdentity(show, current);
    const failure = () => event.source.postMessage({ type: 'next-episode-error' }, location.origin);
    advancing = true;
    try {
      if (!isEpisodeWatched(watched.value, show, current)) void syncHistory(identity, true);
      if (episode.value !== current || event.source !== frame.value?.contentWindow) return;

      const asset = next.links.map(assetOf).find(Boolean);
      if (asset) pendingEpisode = next;
      if (!asset && document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      if (episode.value !== current) return;
      const navigationFailure = await router.push(episodeHref(show, ai, next, ei + 1));
      if (navigationFailure && episode.value === current) {
        failure();
        return;
      }
      if (asset && episode.value === next && event.source === frame.value?.contentWindow) {
        event.source.postMessage(
          {
            type: 'play-next-episode',
            asset,
            next: Boolean(show.episodes[ei + 2]),
            progress: progressKey(show, next, episodeKey),
            title: show.title + ' · ' + next.title,
            configuration: configuration(show, next, ei + 1),
          },
          location.origin,
        );
      }
    } finally {
      pendingEpisode = undefined;
      advancing = false;
    }
  }

  return { frame, playerUrl, playerMessage };
}

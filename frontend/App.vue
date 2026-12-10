<script setup>
import CatalogView from './views/CatalogView.vue';
import EpisodeSourcesView from './views/EpisodeSourcesView.vue';
import SeriesEpisodesView from './views/SeriesEpisodesView.vue';
import {moveFocus} from './composables/useDirectionalFocus.js';
import {computed, nextTick, onMounted, onUnmounted, ref} from 'vue';
import {useCatalog} from './composables/useCatalog.js';
import {useWatchHistory} from './composables/useWatchHistory.js';
import {useEpisodePlayer} from './composables/useEpisodePlayer.js';
import {animeHref, parseLibraryRoute} from './routing.js';
import PlayerDialog from './components/PlayerDialog.vue';

const {library, loading, catalogError, load: loadCatalog} = useCatalog();
const {watchError, watched, busy, watchReady, syncHistory} = useWatchHistory();
const hash = ref(location.hash);

const heading = ref(null);
const route = computed(() => parseLibraryRoute(hash.value, library.value));
const anime = computed(() => library.value.anime[route.value.ai]);
const episode = computed(() => anime.value?.episodes[route.value.ei]);
const home = computed(() => !anime.value && !route.value.missingEpisode);

const title = computed(() => episode.value?.title || (route.value.missingEpisode ? 'الحلقة' : anime.value?.title) || 'مكتبة الأنمي');
const playerDialog = ref(null);
const {dialog, idle, playerUrl, openPlayer, closePlayer, showControls, playerMessage} =
  useEpisodePlayer({anime, route, hash, playerDialog, busy, watched, syncHistory});

function updateRoute() {
  if (hash.value === location.hash) return;
  dialog.value?.close();
  hash.value = location.hash;
  nextTick(() => heading.value?.focus());
}

const refreshWatchHistory = () => void syncHistory();
onMounted(async () => {
  window.addEventListener('hashchange', updateRoute);
  window.addEventListener('message', playerMessage);
  window.addEventListener('focus', refreshWatchHistory);
  refreshWatchHistory();
  await loadCatalog();
});
onUnmounted(() => {
  window.removeEventListener('hashchange', updateRoute);
  window.removeEventListener('message', playerMessage);
  window.removeEventListener('focus', refreshWatchHistory);
});
</script>

<template>
  <a class="skip-link" href="#main" @click.prevent="$refs.heading.focus()">انتقل إلى المحتوى</a>
  <div class="stream-shell" @keydown="moveFocus">
    <header class="stream-header">
      <a href="#" class="stream-brand" data-tv>مكتبتي</a>
      <nav aria-label="التنقل الرئيسي">
        <a href="#" data-tv>المكتبة</a>
        <a href="./latest-episodes.html" data-tv>أحدث الحلقات</a>
      </nav>
    </header>
    <main id="main">
      <nav v-if="!home" class="stream-crumbs" aria-label="مسار التنقل">
        <a href="#" data-tv>المكتبة</a>
        <a v-if="anime && episode" :href="animeHref(anime, route.ai)" data-tv dir="auto">{{ anime.title }}</a>
      </nav>
      <h1 ref="heading" tabindex="-1" dir="auto">{{ title }}</h1>
      <p v-if="catalogError" role="status">{{ catalogError }}</p>
      <p v-if="watchError" role="status">{{ watchError }}</p>
      <p v-if="loading && !library.anime.length" role="status">جارٍ تحميل المكتبة…</p>
      <p v-else-if="route.missingEpisode" role="status">تعذّر العثور على الحلقة.</p>
      <CatalogView v-else-if="home" :anime="library.anime" :watched="watched" />
      <EpisodeSourcesView v-else-if="episode" :key="hash" :episode="episode" @play="openPlayer" />
      <SeriesEpisodesView v-else :key="hash" :anime="anime" :anime-index="route.ai" :watched="watched"
        :busy="busy" :watch-ready="watchReady" @set-watched="syncHistory" />
    </main>
  </div>
  <PlayerDialog ref="playerDialog" :idle="idle" :player-url="playerUrl"
    @close="closePlayer" @show-controls="showControls" />
</template>

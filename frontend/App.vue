<script setup>
import EpisodeShelf from './components/EpisodeShelf.vue';
import SearchToolbar from './components/SearchToolbar.vue';
import CatalogView from './views/CatalogView.vue';
import EpisodeSourcesView from './views/EpisodeSourcesView.vue';
import SeriesEpisodesView from './views/SeriesEpisodesView.vue';
import {moveFocus} from './composables/useDirectionalFocus.js';
import {computed, nextTick, onMounted, onUnmounted, ref} from 'vue';
import {useCatalog} from './composables/useCatalog.js';
import {useWatchHistory} from './composables/useWatchHistory.js';
import {assetOf, useEpisodePlayer} from './composables/useEpisodePlayer.js';
import {parseLibraryRoute} from '../library-data.js';
import {episodeKey} from '../watch-history.js';

const {library, loading, catalogError, load: loadCatalog} = useCatalog();
const {watchError, watched, busy, watchReady, syncHistory} = useWatchHistory();
const hash = ref(location.hash);
const query = ref('');
const order = ref('');
const heading = ref(null);
const route = computed(() => parseLibraryRoute(hash.value, library.value));
const anime = computed(() => library.value.anime[route.value.ai]);
const episode = computed(() => anime.value?.episodes[route.value.ei]);
const home = computed(() => !anime.value && !route.value.missingEpisode);
const searchPlaceholder = computed(() => home.value ? 'ابحث عن أنمي…' : episode.value ? 'ابحث عن مصدر…' : 'ابحث عن حلقة…');
const title = computed(() => episode.value?.title || (route.value.missingEpisode ? 'الحلقة' : anime.value?.title) || 'مكتبة الأنمي');
const animeHref = (show, index) => show.catalogId ? '#anime-id/' + show.catalogId : '#anime/' + index;
const episodeHref = (show, index, item, position) => animeHref(show, index) + '/episode/' +
  (show.catalogId ? encodeURIComponent(item.number) : position);
const {dialog, frame, idle, playerUrl, openPlayer, closePlayer, showControls, playerMessage} =
  useEpisodePlayer({anime, route, hash, query, episodeHref, busy, watched, syncHistory});
const isWatched = (show, item) => watched.value.has(episodeKey(show, item));

const catalog = computed(() => library.value.anime.map((show, index) => ({
  show, index, count: show.episodes.filter(item => isWatched(show, item)).length,
})));
const continueWatching = computed(() => catalog.value.flatMap(({show, index, count}) => {
  if (!count || count === show.episodes.length) return [];
  const position = show.episodes.findIndex(item => !isWatched(show, item));
  return [{show, index, position, item: show.episodes[position]}];
}).slice(0, 6));
const latest = computed(() => catalog.value.flatMap(({show, index}) =>
  show.episodes.map((item, position) => ({show, index, item, position})))
  .filter(({item}) => item.addedOrder)
  .sort((a, b) => b.item.addedOrder - a.item.addedOrder).slice(0, 6));

const filter = items => items.filter(item => item.search.toLowerCase().includes(query.value.trim().toLowerCase()))
  .sort((a, b) => order.value ? a.name.localeCompare(b.name, 'ar', {numeric: true}) : 0);
const posters = computed(() => filter(catalog.value.map(entry => ({...entry, name: entry.show.title, search: entry.show.title}))));
const episodes = computed(() => filter((anime.value?.episodes ?? []).map((item, position) =>
  ({item, position, name: item.title, search: item.title + ' ' + item.number}))));
const sources = computed(() => filter((episode.value?.links ?? []).map(link => ({
  ...link, name: assetOf(link) ? 'شاهد الآن' : link.label,
  search: [link.label, link.quality, new URL(link.url).hostname].join(' '),
}))));

function updateRoute() {
  if (hash.value === location.hash) return;
  dialog.value?.close();
  hash.value = location.hash;
  query.value = '';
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
      <template v-else>
        <template v-if="home && !query.trim()">
          <EpisodeShelf label="متابعة المشاهدة" :entries="continueWatching" :episode-href="episodeHref" />
          <EpisodeShelf label="أحدث الحلقات" :entries="latest" :episode-href="episodeHref" />
        </template>
        <section class="stream-section">
          <h2>{{ home ? 'جميع الأنميات' : episode ? 'مصادر المشاهدة' : 'الحلقات' }}</h2>
          <SearchToolbar v-model:query="query" v-model:order="order" :placeholder="searchPlaceholder" />
          <CatalogView v-if="home" :posters="posters" :anime-href="animeHref" />
          <EpisodeSourcesView v-else-if="episode" :sources="sources" @play="openPlayer" />
          <SeriesEpisodesView v-else :episodes="episodes" :anime="anime" :anime-index="route.ai"
            :episode-href="episodeHref" :busy="busy" :watch-ready="watchReady"
            :is-watched="isWatched" @set-watched="syncHistory" />
          <p v-if="!(home ? posters.length : episode ? sources.length : episodes.length)" role="status">{{ query.trim() ? 'لا توجد نتائج مطابقة.' : 'لا توجد عناصر لعرضها.' }}</p>
        </section>
      </template>
    </main>
  </div>
  <dialog id="video-dialog" ref="dialog" :class="{'controls-idle':idle}" aria-label="مشغّل الحلقة" @close="closePlayer">
    <button id="close-player" type="button" aria-label="إغلاق المشغّل" autofocus @focus="showControls" @click="dialog.close()">×</button>
    <iframe id="video-frame" ref="frame" :src="playerUrl || undefined" title="مشغّل فيديو الحلقة" allow="autoplay; fullscreen" allowfullscreen></iframe>
  </dialog>
</template>

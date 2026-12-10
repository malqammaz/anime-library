<script setup>
import SiteIntro from './components/SiteIntro.vue';



import {moveFocus} from './composables/useDirectionalFocus.js';
import {computed, nextTick, onMounted, onUnmounted, ref, watch} from 'vue';
import {RouterLink, RouterView, useRoute} from 'vue-router';
import {useCatalog} from './composables/useCatalog.js';
import {useWatchHistory} from './composables/useWatchHistory.js';
import {useEpisodePlayer} from './composables/useEpisodePlayer.js';
import {animeHref, parseLibraryRoute} from './routing.js';

const {library, loading, catalogError, load: loadCatalog} = useCatalog();
const {watchError, watched, busy, watchReady, syncHistory} = useWatchHistory();
const currentRoute = useRoute();
const focusedLinks = new Map();

const siteIcon = import.meta.env.BASE_URL + 'site-icon.svg';
const heading = ref(null);
const route = computed(() => parseLibraryRoute("#" + currentRoute.path.slice(1), library.value));
const anime = computed(() => library.value.anime[route.value.ai]);
const episode = computed(() => anime.value?.episodes[route.value.ei]);
const home = computed(() => currentRoute.name === 'home');

const title = computed(() => episode.value?.title || (route.value.missingEpisode ? 'الحلقة' : anime.value?.title) || 'مكتبة الأنمي');
const {frame, playerUrl, playerMessage} =
  useEpisodePlayer({anime, episode, route, busy, watched, syncHistory});

watch(() => currentRoute.path, (path, previousPath) => {
  const focused = document.activeElement?.closest('main a[data-tv]');
  if (focused) focusedLinks.set(previousPath, focused.getAttribute('href'));
  nextTick(() => {
    const previousLink = focusedLinks.get(path);
    const restored = [...document.querySelectorAll('main a[data-tv]')].find(link => link.getAttribute('href') === previousLink);
    if (!playerUrl.value) (restored || heading.value)?.focus();
  });
}, {flush: 'sync'});

const missingRoute = computed(() => !loading.value && (
  route.value.missingEpisode ||
  (currentRoute.name === 'series' && !anime.value) ||
  (currentRoute.name === 'episode' && !episode.value)
));
const refreshWatchHistory = () => void syncHistory();
onMounted(async () => {
  window.addEventListener('message', playerMessage);
  window.addEventListener('focus', refreshWatchHistory);
  refreshWatchHistory();
  await loadCatalog();
});
onUnmounted(() => {
  window.removeEventListener('message', playerMessage);
  window.removeEventListener('focus', refreshWatchHistory);
});
</script>

<template>
  <SiteIntro v-if="home" />
  <a class="skip-link" href="#main" @click.prevent="$refs.heading.focus()">انتقل إلى المحتوى</a>
  <div class="stream-shell" @keydown="moveFocus">
    <header class="stream-header">
      <RouterLink to="/" class="stream-brand" data-tv><img :src="siteIcon" alt="" width="30" height="30">مكتبتي</RouterLink>
      <nav aria-label="التنقل الرئيسي">
        <RouterLink to="/" data-tv>المكتبة</RouterLink>
      </nav>
    </header>
    <main id="main">
      <nav v-if="!home" class="stream-crumbs" aria-label="مسار التنقل">
        <RouterLink to="/" data-tv>المكتبة</RouterLink>
        <RouterLink v-if="anime && episode" :to="animeHref(anime, route.ai)" data-tv dir="auto">{{ anime.title }}</RouterLink>
      </nav>
      <h1 v-if="!anime || episode || missingRoute" ref="heading" tabindex="-1" dir="auto">{{ title }}</h1>
      <p v-if="catalogError" role="status">{{ catalogError }}</p>
      <p v-if="watchError" role="status">{{ watchError }}</p>
      <p v-if="loading && (!library.anime.length || (!home && !anime))" role="status">جارٍ تحميل المكتبة…</p>
      <p v-else-if="missingRoute" role="status">تعذّر العثور على الصفحة.</p>
      <iframe v-else-if="playerUrl" ref="frame" class="inline-player" :src="playerUrl"
        title="مشغّل فيديو الحلقة" allow="autoplay; fullscreen" allowfullscreen></iframe>
      <RouterView v-else v-slot="{ Component }">
        <component v-if="currentRoute.name === 'home'" :is="Component" :anime="library.anime" :watched="watched" />
        <component v-else-if="currentRoute.name === 'episode'" :is="Component" :key="currentRoute.path" :episode="episode" />
        <component v-else-if="currentRoute.name === 'series'" :is="Component" :key="currentRoute.path"
          :anime="anime" :anime-index="route.ai" :watched="watched" :busy="busy"
          :watch-ready="watchReady" @set-watched="syncHistory" />
        <component v-else :is="Component" />
      </RouterView>
    </main>
  </div>
</template>

<style scoped>
.inline-player {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  max-height: 78dvh;
  margin-block: .85rem 1.75rem;
  border: 0;
  border-radius: .85rem;
  background: #090a10;
}
@media (max-width: 36rem) { .inline-player { aspect-ratio: auto; height: max(230px, 56.25vw); } }
</style>

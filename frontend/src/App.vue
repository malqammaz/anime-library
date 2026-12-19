<script setup>
import SiteIntro from './components/SiteIntro.vue';
import UiIcon from './components/UiIcon.vue';
import { moveFocus } from './composables/useDirectionalFocus.js';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { RouterLink, RouterView, useRoute } from 'vue-router';
import { useCatalog } from './composables/useCatalog.ts';
import { useWatchHistory } from './composables/useWatchHistory.js';
import { useEpisodePlayer } from './composables/useEpisodePlayer.js';
import { usePreferences } from './composables/usePreferences.js';
import { useProgressSummary } from './composables/useProgressSummary.js';
import { animeHref, episodeHref, parseLibraryRoute } from './routing.js';

const { library, loading, catalogError, load: loadCatalog } = useCatalog();
const { watchError, watched, busy, watchReady, syncHistory } = useWatchHistory();
const { records, refresh: refreshProgress, receive: receiveProgress } = useProgressSummary();
const {
  preferences,
  preferenceError,
  save: savePreferences,
  toggleFavorite,
  dismiss,
  restore,
  refresh: refreshPreferences,
} = usePreferences();
const currentRoute = useRoute();
const focusedLinks = new Map();
const siteIcon = import.meta.env.BASE_URL + 'site-icon.svg';
const heading = ref(null);
const installPrompt = ref(null);
const installed = ref(window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true);
const iosInstall = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const showInstallHelp = ref(false);
function captureInstall(event) {
  event.preventDefault();
  installPrompt.value = event;
}
function markInstalled() {
  installed.value = true;
  installPrompt.value = null;
  showInstallHelp.value = false;
}
window.addEventListener('beforeinstallprompt', captureInstall);
window.addEventListener('appinstalled', markInstalled);
async function installApp() {
  const prompt = installPrompt.value;
  if (!prompt) { showInstallHelp.value = true; return; }
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === 'accepted') markInstalled();
  } catch {
    showInstallHelp.value = true;
  } finally { installPrompt.value = null; }
}
const route = computed(() => parseLibraryRoute('#' + currentRoute.path.slice(1), library.value));
const anime = computed(() => library.value.anime[route.value.ai]);
const episode = computed(() => anime.value?.episodes[route.value.ei]);
const home = computed(() => currentRoute.name === 'home');
const title = computed(() =>
  currentRoute.name === 'settings'
    ? 'الإعدادات'
    : episode.value?.title ||
      (route.value.missingEpisode ? 'الحلقة' : anime.value?.title) ||
      'مكتبة الأنمي',
);
const previous = computed(() => episode.value && anime.value?.episodes[route.value.ei - 1]);
const next = computed(() => episode.value && anime.value?.episodes[route.value.ei + 1]);
const { frame, playerUrl, playerMessage } = useEpisodePlayer({
  anime,
  episode,
  route,
  busy,
  watched,
  syncHistory,
});
const focusHeading = () =>
  (heading.value || document.querySelector('main h1') || document.getElementById('main'))?.focus();
function focusPlayer() {
  frame.value?.scrollIntoView({ block: 'nearest' });
  frame.value?.contentWindow?.focus();
}
function handlePlayerMessage(event) {
  if (event.origin !== location.origin || event.source !== frame.value?.contentWindow) return;
  if (event.data?.type === 'playback-progress-saved') {
    receiveProgress(event.data.key, event.data.record);
    return;
  }
  void playerMessage(event);
}
watch(
  () => currentRoute.path,
  (path, previousPath) => {
    const focused = document.activeElement?.closest('main a[data-tv]');
    if (focused) focusedLinks.set(previousPath, focused.getAttribute('href'));
    void refreshProgress();
    if (currentRoute.name !== 'episode') void loadCatalog();
    nextTick(() => {
      const previousLink = focusedLinks.get(path);
      const restored = [...document.querySelectorAll('main a[data-tv]')].find(
        (link) => link.getAttribute('href') === previousLink,
      );
      if (!playerUrl.value) {
        if (restored) restored.focus();
        else focusHeading();
      }
    });
  },
  { flush: 'sync' },
);
const missingRoute = computed(
  () =>
    !loading.value &&
    (route.value.missingEpisode ||
      (currentRoute.name === 'series' && !anime.value) ||
      (currentRoute.name === 'episode' && !episode.value)),
);
let lastSharedRefresh = 0;
const refreshAll = (force = false) => {
  const now = Date.now();
  if (!force && now - lastSharedRefresh < 30000) return;
  lastSharedRefresh = now;
  void syncHistory();
  void refreshProgress(force);
  refreshPreferences();
};
const onFocus = () => { refreshAll(); if (currentRoute.name !== 'episode') void loadCatalog(); };
const reconnect = () => { refreshAll(true); if (currentRoute.name !== 'episode' || catalogError.value) void loadCatalog(true); };
let poll;
let lastOrder;
watch(library, (value) => {
  if (!value.anime.length) return;
  const entries = value.anime.flatMap(show=>show.episodes.filter(e=>e.addedOrder).map(e=>({show,e})));
  const fresh = entries.filter(({e})=>e.addedOrder>lastOrder);
  lastOrder = Math.max(lastOrder||0,...entries.map(({e})=>e.addedOrder));
  if (fresh.length && localStorage.getItem('episode-alerts')==='yes' && window.Notification?.permission==='granted') {
    const body = [...new Set(fresh.map(({show})=>show.title))].slice(0,4).join('، ');
    const title = 'حلقات جديدة: '+fresh.length;
    if (navigator.serviceWorker?.controller) {
      navigator.serviceWorker.ready.then(reg=>reg.showNotification(title,{body,tag:'new-episodes'})).catch(()=>{});
    } else {
      try { new Notification(title,{body}); } catch { /* unsupported */ }
    }
  }
},{immediate:true});
onMounted(async () => {
  poll=setInterval(()=>{ if(currentRoute.name!=='episode') void loadCatalog(); }, 300000);
  window.addEventListener('message', handlePlayerMessage);
  window.addEventListener('focus', onFocus);
  window.addEventListener('online', reconnect);
  refreshAll();
  await loadCatalog();
});
onUnmounted(() => {
  clearInterval(poll);
  window.removeEventListener('beforeinstallprompt', captureInstall);
  window.removeEventListener('appinstalled', markInstalled);
  window.removeEventListener('message', handlePlayerMessage);
  window.removeEventListener('focus', onFocus);
  window.removeEventListener('online', reconnect);
});
</script>
<template>
  <SiteIntro />
  <a class="skip-link" href="#main" @click.prevent="focusHeading">انتقل إلى المحتوى</a>
  <div class="stream-shell" @keydown="moveFocus">
    <header class="stream-header">
      <RouterLink to="/" class="stream-brand" data-tv
        ><img :src="siteIcon" alt="" width="32" height="32" />مكتبتي</RouterLink
      >
      <nav aria-label="التنقل الرئيسي">
        <RouterLink to="/" class="header-home" data-tv><UiIcon name="home" />المكتبة</RouterLink
        ><RouterLink to="/settings" class="header-home" data-tv
          ><UiIcon name="settings" />الإعدادات</RouterLink
        >
        <button v-if="!installed && (installPrompt || iosInstall)" type="button" class="ui-button install-app" @click="installApp" data-tv><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>تثبيت التطبيق</button>
      </nav>
    </header>
    <div v-if="showInstallHelp && !installed" class="notice" role="status">لتثبيت التطبيق، افتح قائمة المتصفح واختر تثبيت التطبيق أو إضافة إلى الشاشة الرئيسية. <button type="button" class="ui-button" @click="showInstallHelp = false">إغلاق</button></div>
    <main id="main" tabindex="-1">
      <nav v-if="!home" class="stream-crumbs" aria-label="مسار التنقل">
        <ol>
          <li><RouterLink to="/" data-tv>المكتبة</RouterLink></li>
          <li v-if="anime && episode">
            <RouterLink :to="animeHref(anime, route.ai)" data-tv
              ><bdi>{{ anime.title }}</bdi></RouterLink
            >
          </li>
          <li aria-current="page">
            <bdi>{{ title }}</bdi>
          </li>
        </ol>
      </nav>
      <h1
        v-if="currentRoute.name !== 'settings' && (!anime || episode || missingRoute)"
        ref="heading"
        tabindex="-1"
        dir="auto"
      >
        {{ title }}
      </h1>
      <div v-if="catalogError" class="notice" role="status">{{ catalogError }} <button type="button" class="ui-button" @click="loadCatalog(true)" data-tv>إعادة المحاولة</button></div>
      <p v-if="watchError" class="notice" role="status">{{ watchError }}</p>
      <p v-if="preferenceError" class="notice" role="status">{{ preferenceError }}</p>
      <div
        v-if="
          currentRoute.name !== 'settings' &&
          loading &&
          (!library.anime.length || (!home && !anime))
        "
        aria-busy="true"
        aria-label="جارٍ تحميل المكتبة"
        role="status"
      >
        <p>جارٍ تحميل المكتبة…</p>
        <div class="skeleton-grid" aria-hidden="true">
          <div v-for="i in 8" :key="i" class="skeleton-card" />
        </div>
      </div>
      <div v-else-if="missingRoute" class="empty-state" role="status">
        <p>تعذّر العثور على الصفحة.</p>
        <RouterLink to="/" class="ui-button" data-tv>العودة إلى المكتبة</RouterLink>
      </div>
      <template v-else>
        <iframe
          v-if="playerUrl"
          ref="frame"
          class="inline-player"
          :src="playerUrl"
          title="مشغّل فيديو الحلقة"
          allow="autoplay; fullscreen; picture-in-picture"
          allowfullscreen
        />
        <nav v-if="episode" class="episode-nav" aria-label="التنقل بين الحلقات">
          <RouterLink
            v-if="previous"
            :to="episodeHref(anime, route.ai, previous, route.ei - 1)"
            class="ui-button"
            data-tv
            ><UiIcon name="previous" />الحلقة السابقة</RouterLink
          >
          <RouterLink :to="animeHref(anime, route.ai)" class="ui-button" data-tv
            ><UiIcon name="list" />كل الحلقات</RouterLink
          >
          <RouterLink
            v-if="next"
            :to="episodeHref(anime, route.ai, next, route.ei + 1)"
            class="ui-button"
            data-tv
            >الحلقة التالية<UiIcon name="next"
          /></RouterLink>
        </nav>
        <RouterView v-slot="{ Component }">
          <component
            v-if="home"
            :is="Component"
            :anime="library.anime"
            :watched="watched"
            :progress-records="records"
            :preferences="preferences"
            @favorite="toggleFavorite"
            @dismiss="dismiss"
          />
          <component
            v-else-if="currentRoute.name === 'settings'"
            :is="Component"
            :preferences="preferences"
            :anime="library.anime"
            @preferences="savePreferences"
          />
          <component
            v-else-if="episode"
            :is="Component"
            :key="currentRoute.path"
            :episode="episode"
            :has-player="Boolean(playerUrl)"
            @focus-player="focusPlayer"
          />
          <component
            v-else-if="anime"
            :is="Component"
            :key="currentRoute.path"
            :anime="anime"
            :catalog="library.anime"
            :anime-index="route.ai"
            :watched="watched"
            :busy="busy"
            :watch-ready="watchReady"
            :progress-records="records"
            :preferences="preferences"
            @set-watched="syncHistory"
            @favorite="toggleFavorite"
            @preferences="savePreferences"
            @restore="restore"
          />
        </RouterView>
      </template>
    </main>
  </div>
</template>
<style scoped>
.install-app { display: inline-flex; align-items: center; gap: .35rem; white-space: nowrap; font-size: .8rem; padding-inline: .55rem; }
@media (max-width: 420px) { .stream-header { flex-wrap: wrap; } .stream-header nav { flex-wrap: wrap; } }

.inline-player {
  display: block;
  width: 100%;
  aspect-ratio: 16/9;
  max-height: 78dvh;
  margin-block: 0.75rem 1rem;
  border: 0;
  border-radius: var(--radius);
  background: #090a10;
}
.episode-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-block: 1rem;
}
#main:focus {
  outline: none;
}
@media (max-width: 420px) {
  .stream-header nav {
    gap: 0.1rem;
  }
  .header-home {
    padding-inline: 0.3rem;
    font-size: 0.8rem;
  }
  .stream-brand {
    font-size: 1.2rem;
  }
}
@media (max-width: 36rem) {
  .inline-player {
    aspect-ratio: auto;
    height: max(230px, 56.25vw);
  }
  .episode-nav .ui-button {
    flex: 1 1 auto;
    font-size: 0.8rem;
    padding-inline: 0.5rem;
  }
}
</style>

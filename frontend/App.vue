<script setup>
import {computed, nextTick, onMounted, onUnmounted, ref, shallowRef} from 'vue';
import {createCatalogDatabase} from '../catalog-database.js';
import {normalizeLibrary, parseLibraryRoute} from '../library-data.js';
import {episodeKey} from '../watch-history.js';
import {createSharedWatchHistory} from '../shared-watch-history.js';

const cacheKey = 'anime-library-v1';
const assetPattern = /^https:\/\/github\.com\/malqammaz\/anime-library\/releases\/download\/episode-videos\/(episode-[a-f0-9]{64}\.(?:mp4|mkv|webm|mov|m4v|avi))$/;
const library = shallowRef({anime: []});
try {
  const cached = localStorage.getItem(cacheKey);
  if (cached) library.value = normalizeLibrary(JSON.parse(cached));
} catch {}
const hash = ref(location.hash);
const query = ref('');
const order = ref('');
const loading = ref(true);
const catalogError = ref('');
const watchError = ref('');
const watched = shallowRef(new Set());
const busy = ref(false);
const watchReady = ref(false);
const history = createSharedWatchHistory();
const dialog = ref(null);
const frame = ref(null);
const heading = ref(null);
const idle = ref(false);
const playerUrl = ref('');
let playback;
let returnFocus;

const route = computed(() => parseLibraryRoute(hash.value, library.value));
const anime = computed(() => library.value.anime[route.value.ai]);
const episode = computed(() => anime.value?.episodes[route.value.ei]);
const home = computed(() => !anime.value && !route.value.missingEpisode);
const title = computed(() => episode.value?.title || (route.value.missingEpisode ? 'الحلقة' : anime.value?.title) || 'مكتبة الأنمي');
const assetOf = link => assetPattern.exec(link.url)?.[1];
const animeHref = (show, index) => show.catalogId ? '#anime-id/' + show.catalogId : '#anime/' + index;
const episodeHref = (show, index, item, position) => animeHref(show, index) + '/episode/' +
  (show.catalogId ? encodeURIComponent(item.number) : position);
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

async function syncHistory(key, value) {
  if (busy.value) return false;
  busy.value = true;
  try {
    if (key) await history.set(key, value);
    watched.value = new Set(await history.load());
    watchReady.value = true;
    watchError.value = '';
    return true;
  } catch {
    watchError.value = 'تعذّر تحديث سجل المشاهدة. حاول مجددًا.';
    return false;
  } finally {
    busy.value = false;
  }
}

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
  playerUrl.value = './video-player.html?next=' + Number(Boolean(playback.show.episodes[playback.position + 1])) + '&asset=' + encodeURIComponent(asset);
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

function updateRoute() {
  if (hash.value === location.hash) return;
  dialog.value?.close();
  hash.value = location.hash;
  query.value = '';
  nextTick(() => heading.value?.focus());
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
    if (playback === current) location.hash = href;
    return;
  }
  setPlayback(show, index, position + 1);
  hash.value = href;
  query.value = '';
  location.hash = href;
  event.source.postMessage({type: 'play-next-episode', asset, next: Boolean(show.episodes[position + 2])}, location.origin);
}

function moveFocus(event) {
  const directions = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
  const vector = directions[event.key];
  if (!vector || !event.target.matches('[data-tv]')) return;
  const origin = event.target.getBoundingClientRect();
  const [x, y] = vector;
  let best;
  let score = Infinity;
  for (const node of document.querySelectorAll('[data-tv]')) {
    if (node === event.target || node.disabled || !node.getClientRects().length) continue;
    const rect = node.getBoundingClientRect();
    const dx = rect.left + rect.width / 2 - origin.left - origin.width / 2;
    const dy = rect.top + rect.height / 2 - origin.top - origin.height / 2;
    const forward = dx * x + dy * y;
    const across = Math.abs(dx * y + dy * x);
    if (forward <= 0 || across > forward) continue;
    const distance = forward + 2 * across;
    if (distance < score) { best = node; score = distance; }
  }
  if (best) { event.preventDefault(); best.focus(); }
}

const refreshWatchHistory = () => void syncHistory();
onMounted(async () => {
  window.addEventListener('hashchange', updateRoute);
  window.addEventListener('message', playerMessage);
  window.addEventListener('focus', refreshWatchHistory);
  refreshWatchHistory();
  try {
    const record = await createCatalogDatabase().load();
    library.value = normalizeLibrary(record?.document);
    try { localStorage.setItem(cacheKey, JSON.stringify(library.value)); } catch {}
  } catch {
    catalogError.value = 'تعذّر تحميل أحدث نسخة من المكتبة.';
  } finally {
    loading.value = false;
  }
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
          <section v-for="row in [{label:'متابعة المشاهدة', entries:continueWatching}, {label:'أحدث الحلقات', entries:latest}]" :key="row.label" v-show="row.entries.length" class="stream-section">
            <h2>{{ row.label }}</h2>
            <div class="stream-row">
              <a v-for="{show,index,item,position} in row.entries" :key="episodeHref(show,index,item,position)" class="stream-tile" :href="episodeHref(show,index,item,position)" data-tv>
                <img v-if="show.image" :src="show.image" alt="" loading="lazy" referrerpolicy="no-referrer" @error="$event.target.hidden = true">
                <span class="stream-caption"><strong dir="auto">{{ show.title }}</strong><span>{{ item.title }}</span></span>
              </a>
            </div>
          </section>
        </template>
        <section class="stream-section">
          <h2>{{ home ? 'جميع الأنميات' : episode ? 'مصادر المشاهدة' : 'الحلقات' }}</h2>
          <div class="stream-toolbar">
            <input v-model="query" type="search" :placeholder="home ? 'ابحث عن أنمي…' : episode ? 'ابحث عن مصدر…' : 'ابحث عن حلقة…'" aria-label="بحث" data-tv>
            <select v-model="order" aria-label="الترتيب" data-tv><option value="">الترتيب الافتراضي</option><option value="name">حسب الاسم</option></select>
          </div>
          <div v-if="home" class="stream-posters">
            <a v-for="{show,index,count} in posters" :key="animeHref(show,index)" :href="animeHref(show,index)" class="stream-poster" data-tv>
              <div class="stream-art"><img v-if="show.image" :src="show.image" alt="" loading="lazy" referrerpolicy="no-referrer" @error="$event.target.hidden = true"></div>
              <strong dir="auto">{{ show.title }}</strong>
              <span>{{ count }} من {{ show.episodes.length }} حلقة</span>
            </a>
          </div>
          <div v-else-if="episode" class="stream-links">
            <a v-for="link in sources" :key="link.url" :href="link.url" :aria-haspopup="assetOf(link) ? 'dialog' : undefined" class="stream-entry" @click="openPlayer($event, link)" data-tv>
              <strong dir="auto">{{ link.name }}</strong><span>{{ link.quality }}</span>
            </a>
          </div>
          <div v-else class="stream-links">
            <div v-for="{item,position} in episodes" :key="position" class="stream-episode">
              <a :href="episodeHref(anime,route.ai,item,position)" class="stream-entry" data-tv>{{ item.title }}</a>
              <button type="button" :disabled="busy || !watchReady" :aria-pressed="isWatched(anime,item)" @click="syncHistory(episodeKey(anime,item),!isWatched(anime,item))" data-tv>{{ isWatched(anime,item) ? '✓ تمت المشاهدة' : 'وضع علامة كمُشاهد' }}</button>
            </div>
          </div>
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

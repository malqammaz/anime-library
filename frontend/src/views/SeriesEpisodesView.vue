<script setup>
import { computed, ref, watch } from 'vue';
import SearchToolbar from '../components/SearchToolbar.vue';
import UiIcon from '../components/UiIcon.vue';
import { EPISODES_PER_PAGE, pageCount as countPages, pageSlice } from '../utils/episodeRange.ts';
import { showKey } from '../utils/preferences.js';
import { animeHref, episodeHref } from '../routing.js';
import { watchIdentity } from '../../../watch-history.js';
import {
  episodeEntries,
  resumeFor,
  isPartial,
  percent,
  formatTime,
} from '../player/progressSummary.js';
const props = defineProps({
  anime: Object,
  animeIndex: Number,
  catalog: Array,
  busy: Boolean,
  watchReady: Boolean,
  watched: Set,
  progressRecords: Object,
  preferences: Object,
});
const seasons = computed(()=> (props.catalog||[]).map((show,index)=>({show,index})).filter(({show})=>
  props.anime.series && show.series===props.anime.series));
const emit = defineEmits(['set-watched', 'favorite', 'preferences', 'restore']);
const query = ref(''),
  order = ref(''),
  layout = ref(props.preferences.layout),
  range = ref(0);
const pageSize = EPISODES_PER_PAGE;
function hasEpisodeNumber(item) {
  const normalize = value => String(value).replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 1776)).trim();
  const title = normalize(item.title), number = normalize(item.number);
  return title === number || title === 'الحلقة ' + number || title.toLowerCase() === 'episode ' + number;
}
watch([query, order], () => {
  range.value = 0;
});
watch(() => props.preferences.layout, (value) => { layout.value = value; });
watch(layout, (value) => { if (value !== props.preferences.layout) emit('preferences', { layout: value }); });
const favorite = computed(() => props.preferences.favorites.includes(showKey(props.anime)));
const hidden = computed(() => props.preferences.dismissed.includes(showKey(props.anime)));
const entries = computed(() =>
  episodeEntries(props.anime, props.animeIndex, props.watched, props.progressRecords),
);
const watchedCount = computed(() => entries.value.filter((e) => e.watched).length);
const resume = computed(() => resumeFor(entries.value));
const episodes = computed(() => {
  const term = query.value.trim().toLowerCase();
  const result = entries.value.filter((e) =>
    (e.item.title + ' ' + e.item.number).toLowerCase().includes(term),
  );
  if (order.value === 'name')
    result.sort((a, b) => a.item.title.localeCompare(b.item.title, 'ar', { numeric: true }));
  if (order.value === 'reverse') result.reverse();
  return result;
});
const pageCount = computed(() => countPages(episodes.value.length, pageSize));
const visibleEpisodes = computed(() => pageSlice(episodes.value, range.value, pageSize));
watch(pageCount, (n) => {
  range.value = Math.min(range.value, Math.max(0, n - 1));
});
const sorts = [
  { value: '', label: 'ترتيب الحلقات' },
  { value: 'reverse', label: 'من الأخير للأول' },
  { value: 'name', label: 'حسب الاسم' },
];
</script>
<template>
  <section class="series-header">
    <img
      v-if="anime.image"
      :src="anime.image"
      class="hero-bg"
      alt=""
      aria-hidden="true"
      referrerpolicy="no-referrer"
      @error="$event.target.hidden = true"
    />
    <div class="hero-poster">
      <UiIcon name="image" /><img
        v-if="anime.image"
        :src="anime.image"
        alt=""
        referrerpolicy="no-referrer"
        @error="$event.target.hidden = true"
      />
    </div>
    <div class="hero-content">
      <span class="hero-label">مسلسل أنمي</span>
      <nav v-if="seasons.length>1" aria-label="المواسم">
        <RouterLink v-for="{show,index} in seasons" :key="index" class="ui-button" data-tv :to="animeHref(show,index)">{{ show.title }}</RouterLink>
      </nav>
      <h1 tabindex="-1" dir="auto">{{ anime.title }}</h1>
      <p>{{ watchedCount }} من {{ anime.episodes.length }} حلقة شوهدت</p>
      <progress
        v-if="anime.episodes.length"
        class="ui-progress"
        :class="{ complete: watchedCount === anime.episodes.length }"
        :value="watchedCount"
        :max="anime.episodes.length"
        aria-label="تقدّم المسلسل"
      />
      <RouterLink
        v-if="resume"
        :to="episodeHref(anime, animeIndex, resume.item, resume.position)"
        class="ui-button primary"
        data-tv
        ><UiIcon name="play" />{{
          watchedCount || isPartial(resume.progress) ? 'متابعة المشاهدة' : 'ابدأ المشاهدة'
        }}
        · {{ resume.item.title }}</RouterLink
      >
      <RouterLink
        v-else-if="entries.length"
        :to="episodeHref(anime, animeIndex, entries[0].item, 0)"
        class="ui-button"
        data-tv
        ><UiIcon name="play" />إعادة المشاهدة</RouterLink
      >
      <div class="hero-actions">
        <button
          type="button"
          class="ui-button"
          :aria-pressed="favorite"
          @click="emit('favorite', showKey(anime))"
          data-tv
        >
          <UiIcon name="heart" />{{ favorite ? 'إزالة من قائمتي' : 'إضافة إلى قائمتي' }}</button
        ><button
          v-if="hidden"
          type="button"
          class="ui-button"
          @click="emit('restore', showKey(anime))"
          data-tv
        >
          إظهار في متابعة المشاهدة
        </button>
      </div>
    </div>
  </section>
  <section class="stream-section">
    <div class="section-head">
      <h2>الحلقات</h2>
      <div class="layout-tools">
        <button
          type="button"
          class="ui-button"
          :aria-pressed="layout === 'list'"
          @click="layout = 'list'"
          aria-label="عرض قائمة"
          data-tv
        >
          <UiIcon name="list" /></button
        ><button
          type="button"
          class="ui-button"
          :aria-pressed="layout === 'grid'"
          @click="layout = 'grid'"
          aria-label="عرض شبكة"
          data-tv
        >
          <UiIcon name="grid" />
        </button>
      </div>
    </div>
    <SearchToolbar
      v-model:query="query"
      v-model:order="order"
      :options="sorts"
      placeholder="ابحث عن حلقة…"
    />
    <label v-if="pageCount > 1" class="range-control"
      >نطاق الحلقات
      <select v-model.number="range" data-tv>
        <option v-for="n in pageCount" :key="n" :value="n - 1">
          {{ (n - 1) * pageSize + 1 }}–{{ Math.min(n * pageSize, episodes.length) }}
        </option>
      </select></label
    >
    <div class="episode-list" :class="layout">
      <div
        v-for="entry in visibleEpisodes"
        :key="entry.position"
        class="stream-episode"
        :class="{ partial: !entry.watched && isPartial(entry.progress) }"
      >
        <RouterLink
          :to="episodeHref(anime, animeIndex, entry.item, entry.position)"
          class="stream-entry"
          data-tv
        >
          <span class="episode-play" aria-hidden="true"><UiIcon name="play" /></span>
          <img
            v-if="entry.item.thumbnail"
            class="episode-thumb"
            :src="entry.item.thumbnail"
            loading="lazy"
              decoding="async"
            alt=""
            referrerpolicy="no-referrer"
            @error="$event.target.hidden = true"
          /><span v-if="!hasEpisodeNumber(entry.item)" class="episode-number">{{ entry.item.number }}</span>
          <span class="episode-info"
            ><strong dir="auto">{{ entry.item.title }}</strong>
            <small v-if="entry.watched" class="watched-text"
              ><UiIcon name="check" />تمت المشاهدة</small
            >
            <template v-else-if="isPartial(entry.progress)"
              ><small dir="auto"
                >{{ formatTime(entry.progress.seconds)
                }}<template v-if="entry.progress.duration">
                  / {{ formatTime(entry.progress.duration) }}</template
                ></small
              ><progress
                v-if="percent(entry.progress) !== null"
                class="ui-progress"
                :value="percent(entry.progress)"
                max="100"
                aria-label="تقدّم الحلقة"
            /></template>
            <small v-else>لم تتم المشاهدة</small>
          </span>
        </RouterLink>
        <button
          type="button"
          class="ui-button watch-toggle"
          :class="{ watched: entry.watched }"
          :disabled="!watchReady"
          :aria-pressed="entry.watched"
          :aria-label="(entry.watched ? 'إلغاء علامة المشاهدة: ' : 'وضع علامة كمُشاهد: ') + entry.item.title"
          :title="entry.watched ? 'إلغاء علامة المشاهدة' : 'وضع علامة كمُشاهد'"
          @click="emit('set-watched', watchIdentity(anime, entry.item), !entry.watched)"
          data-tv
        >
          <UiIcon :name="entry.watched ? 'check' : 'circle'" /><span class="watch-label">{{ entry.watched ? 'تمت المشاهدة' : 'وضع علامة كمُشاهد' }}</span>
        </button>
      </div>
    </div>
    <p v-if="!episodes.length" class="empty-state" role="status">لا توجد حلقات مطابقة.</p>
  </section>
</template>
<style scoped>
.series-header {
  isolation: isolate;
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: clamp(1rem, 4vw, 3rem);
  padding: clamp(1rem, 4vw, 3rem);
  min-height: 250px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--surface);
}
.hero-bg {
  position: absolute;
  z-index: -2;
  inset: -20px;
  width: calc(100% + 40px);
  height: calc(100% + 40px);
  object-fit: cover;
  filter: blur(18px);
  opacity: 0.36;
}
.series-header::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: 0;
  background: linear-gradient(270deg, #0c0b0ce6, #0c0b0c90);
}
.hero-poster {
  position: relative;
  flex: 0 0 clamp(90px, 22vw, 190px);
  display: grid;
  place-items: center;
  aspect-ratio: 2/3;
  border-radius: var(--radius);
  overflow: hidden;
  background: var(--raised);
  color: var(--muted);
  font-size: 2rem;
}
.hero-poster img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.hero-content {
  display: grid;
  gap: 0.75rem;
  min-width: 0;
  width: min(100%, 42rem);
}
.hero-content h1,
.hero-content p {
  margin: 0;
}
.hero-label {
  color: var(--muted);
  font-size: 0.85rem;
}
.hero-content .ui-progress {
  max-width: 25rem;
}
.hero-content .ui-button {
  justify-self: start;
  text-align: start;
}
.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.range-control {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin-block: 0.8rem;
}
.range-control select {
  min-height: 44px;
  background: var(--surface);
  color: var(--text);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 0.5rem;
}
.episode-thumb {
  width: clamp(70px, 12vw, 140px);
  aspect-ratio: 16/9;
  object-fit: cover;
  border-radius: 8px;
  flex: none;
}
.layout-tools {
  display: flex;
  gap: 0.4rem;
}
.episode-list {
  display: grid;
  gap: 0.65rem;
}
.episode-list.grid {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
}
.stream-episode {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  border: 1px solid var(--line);
  padding: 0.65rem;
  min-width: 0;
}
.stream-episode.partial {
  border-inline-start: 3px solid var(--accent);
}
.stream-entry {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  gap: 0.8rem;
  border-radius: var(--button-radius);
  padding: 0.3rem;
}
.stream-entry:hover {
  background: var(--raised);
}
.episode-number {
  flex: none;
  display: grid;
  place-items: center;
  min-width: 44px;
  min-height: 44px;
  padding: 0.35rem;
  background: var(--raised);
  border-radius: var(--button-radius);
  font-weight: 700;
}
.episode-info {
  min-width: 0;
  flex: 1;
  display: grid;
  gap: 0.35rem;
  overflow-wrap: anywhere;
}
.episode-info small {
  color: var(--muted);
  font-size: 0.8rem;
}
.episode-info .watched-text {
  color: var(--green);
  display: flex;
  gap: 0.3rem;
  align-items: center;
}
.episode-play {
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: #fff;
  background: var(--button-red);
  transition: background var(--transition), transform var(--transition);
}
.episode-play :deep(svg) {
  width: 24px;
  height: 24px;
  fill: currentColor;
  stroke: none;
  transform: translateX(1px);
}
.stream-entry:hover .episode-play,
.stream-entry:focus-visible .episode-play {
  background: #b91e32;
  transform: scale(1.06);
}
.grid .episode-thumb { order: -1; }
.watch-toggle {
  font-size: 0.8rem;
  flex: none;
}
.grid .stream-episode {
  flex-direction: column;
  align-items: stretch;
}
@media (max-width: 38rem) {
  .series-header {
    min-height: 0;
    align-items: flex-start;
  }
  .stream-episode { gap: 0.35rem; padding: 0.35rem; flex-wrap: nowrap; }
  .stream-entry { gap: 0.45rem; padding: 0.3rem; }
  .episode-info { gap: 0.15rem; }
  .episode-info strong { font-size: 0.95rem; }
  .episode-info small { font-size: 0.76rem; }
  .episode-number { min-width: 32px; min-height: 36px; font-size: 0.85rem; }
  .watch-toggle { min-width: 44px; min-height: 44px; width: 44px; padding: 0; margin-inline-start: auto; font-size: 1rem; }
  .watch-label { display: none; }
  .hero-content { gap: 0.45rem; }
  .hero-content h1 { font-size: clamp(1.15rem, 5vw, 1.65rem); }
  .hero-content p { font-size: 0.82rem; }
  .hero-content .ui-button { font-size: 0.8rem; padding: 0.4rem 0.6rem; }
  .series-header { gap: 0.75rem; padding: 0.75rem; }
  .grid .watch-toggle { align-self: end; }
  .episode-list.grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .grid .stream-entry { flex-wrap: wrap; }
  .grid .episode-thumb { width: 100%; }
  .episode-thumb { width: min(70px, 19vw); }
  .grid .episode-info {
    flex: 1 1 0;
  }
}
</style>

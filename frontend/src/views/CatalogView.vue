<script setup>
import { computed, ref } from 'vue';
import LibraryOverview from '../components/LibraryOverview.vue';
import SearchToolbar from '../components/SearchToolbar.vue';
import EpisodeShelf from '../components/EpisodeShelf.vue';
import UiIcon from '../components/UiIcon.vue';
import { newestOrder } from '../utils/episodeRange.ts';
import { showKey } from '../utils/preferences.js';
import { animeHref } from '../routing.js';
import { catalogRows, continueEntries, latestGroups } from '../player/progressSummary.js';
const props = defineProps({
  anime: Array,
  watched: Set,
  progressRecords: Object,
  preferences: Object,
});
const emit = defineEmits(['favorite', 'dismiss']);
const query = ref(''),
  order = ref(''),
  filter = ref('all');
const filters = [
  { value: 'all', label: 'الكل' },
  { value: 'watching', label: 'أشاهد الآن' },
  { value: 'completed', label: 'مكتمل' },
  { value: 'unwatched', label: 'لم أبدأ' },
  { value: 'favorites', label: 'قائمتي' },
];
const rows = computed(() => catalogRows(props.anime, props.watched, props.progressRecords));
const continueWatching = computed(() =>
  continueEntries(
    rows.value.filter((row) => !props.preferences.dismissed.includes(showKey(row.show))),
  ),
);
const latest = computed(() => latestGroups(rows.value.map(row=>({...row,entries:row.entries.filter(e=>!e.watched)}))));
const posters = computed(() => {
  const term = query.value.trim().toLowerCase();
  const result = rows.value.filter(
    (row) =>
      (filter.value === 'all' ||
        (filter.value === 'favorites'
          ? props.preferences.favorites.includes(showKey(row.show))
          : row.state === filter.value)) &&
      row.name.toLowerCase().includes(term),
  );
  if (order.value === 'name')
    result.sort((a, b) => a.name.localeCompare(b.name, 'ar', { numeric: true }));
  if (order.value === 'recent')
    result.sort((a, b) => newestOrder(b.show.episodes) - newestOrder(a.show.episodes));
  return result;
});
const sorts = [
  { value: '', label: 'الترتيب الافتراضي' },
  { value: 'name', label: 'حسب الاسم' },
  { value: 'recent', label: 'الأحدث إضافة' },
];
</script>
<template>
  <SearchToolbar
    v-model:query="query"
    v-model:order="order"
    :options="sorts"
    placeholder="ابحث عن أنمي…"
  />
  <template v-if="!query.trim() && filter === 'all'">
    <EpisodeShelf
      label="متابعة المشاهدة"
      :entries="continueWatching"
      dismissible
      @dismiss="emit('dismiss', showKey($event))"
    />
    <LibraryOverview :rows="rows" />
    <EpisodeShelf label="حلقات جديدة لم تشاهدها"  :entries="latest" />
  </template>
  <section class="stream-section">
    <div class="section-head">
      <h2>{{ filter === 'favorites' ? 'قائمتي' : 'جميع الأنميات' }}</h2>
      <span>{{ posters.length }} أنمي</span>
    </div>
    <div class="filters" role="group" aria-label="حالة المشاهدة">
      <button
        v-for="option in filters"
        :key="option.value"
        type="button"
        class="ui-button"
        :aria-pressed="filter === option.value"
        @click="filter = option.value"
        data-tv
      >
        {{ option.label }}
      </button>
    </div>
    <div class="stream-posters">
      <article
        v-for="{ show, index, count, state } in posters"
        :key="animeHref(show, index)"
        class="poster-wrap"
      >
        <RouterLink :to="animeHref(show, index)" class="stream-poster" data-tv>
          <div class="stream-art">
            <UiIcon name="image" class="fallback-art" /><img
              v-if="show.image"
              :src="show.image"
              alt=""
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
              @error="$event.target.hidden = true"
            />
            <span v-if="state === 'completed'" class="completed-label"
              ><UiIcon name="check" /> مكتمل</span
            >
            <span class="poster-play"><UiIcon name="play" /></span>
          </div>
          <span class="poster-details"
            ><strong dir="auto">{{ show.title }}</strong
            ><span class="poster-count">{{ count }} من {{ show.episodes.length }} حلقة</span>
            <progress
              v-if="show.episodes.length"
              class="ui-progress"
              :class="{ complete: state === 'completed' }"
              :value="count"
              :max="show.episodes.length"
              aria-label="تقدّم المشاهدة"
            />
          </span> </RouterLink
        ><button
          type="button"
          class="favorite-button"
          :aria-label="
            preferences.favorites.includes(showKey(show)) ? 'إزالة من قائمتي' : 'إضافة إلى قائمتي'
          "
          :aria-pressed="preferences.favorites.includes(showKey(show))"
          @click="emit('favorite', showKey(show))"
          data-tv
        >
          <UiIcon name="heart" />
        </button>
      </article>
    </div>
    <p v-if="!posters.length" class="empty-state" role="status">لا توجد نتائج مطابقة.</p>
  </section>
</template>
<style scoped>
.filters {
  display: flex;
  flex-wrap: nowrap;
  gap: 0.4rem;
  overflow-x: auto;
  padding: 5px 5px 8px;
  margin: -5px -5px 0.65rem;
  scrollbar-width: thin;
  scrollbar-color: var(--line) transparent;
}
.filters .ui-button {
  flex: none;
  white-space: nowrap;
  font-size: 0.9rem;
}
.filters [aria-pressed='true'] {
  background: var(--raised);
  border-color: var(--focus);
}
.stream-posters {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: clamp(0.65rem, 1.6vw, 1.1rem);
}
.poster-wrap {
  position: relative;
  min-width: 0;
  display: flex;
}
.poster-wrap .stream-poster {
  width: 100%;
}
.favorite-button {
  position: absolute;
  inset-block-start: 0.5rem;
  inset-inline-end: 0.5rem;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 1px solid #ffffff70;
  color: #fff;
  background: #0c0b0cd9;
}
.favorite-button[aria-pressed='true'] {
  color: var(--accent);
}
.favorite-button[aria-pressed='true'] :deep(svg) {
  fill: currentColor;
}
.stream-poster {
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: var(--surface);
  text-decoration: none;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  overflow: hidden;
  transition:
    transform var(--transition),
    border-color var(--transition);
}
.stream-poster:hover,
.stream-poster:focus-visible {
  transform: translateY(-3px);
  border-color: var(--accent);
}
.stream-art {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 2/3;
  overflow: hidden;
  background: linear-gradient(145deg, var(--raised), var(--background));
}
.stream-art img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.fallback-art {
  font-size: 2rem;
  color: var(--muted);
}
.poster-play {
  position: absolute;
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: #0c0b0cd9;
  border: 1px solid #ffffff80;
  opacity: 0;
  transform: scale(0.9);
  transition:
    opacity var(--transition),
    transform var(--transition);
  font-size: 1.3rem;
}
.stream-poster:hover .poster-play,
.stream-poster:focus-visible .poster-play {
  opacity: 1;
  transform: scale(1);
}
.completed-label {
  max-width: calc(100% - 4.1rem);
  position: absolute;
  top: 0.6rem;
  inset-inline-start: 0.6rem;
  display: flex;
  align-items: center;
  gap: 0.3rem;
  background: #0c0b0ce0;
  padding: 0.3rem 0.5rem;
  border-radius: 6px;
  color: var(--green);
  font-size: 0.75rem;
}
.poster-details {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.8rem;
}
.poster-details strong {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  line-height: 1.4;
  min-height: 2.8em;
}
.poster-count {
  margin-block-start: auto;
  color: var(--muted);
  font-size: 0.82rem;
}
@media (max-width: 78rem) {
  .stream-posters {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}
@media (max-width: 68rem) {
  .stream-posters {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@media (max-width: 52rem) {
  .stream-posters {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 38rem) {
  .stream-posters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .poster-details {
    padding: 0.6rem;
    gap: 0.35rem;
  }
  .filters .ui-button { padding-inline: 0.75rem; font-size: 0.85rem; }
  .completed-label { font-size: 0.68rem; padding: 0.25rem; }
}
</style>

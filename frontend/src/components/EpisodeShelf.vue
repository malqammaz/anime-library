<script setup>
import { animeHref, episodeHref } from '../routing.js';
import { formatTime, percent, isPartial } from '../player/progressSummary.js';
import UiIcon from './UiIcon.vue';
defineProps({ label: String, entries: Array, dismissible: Boolean });
const emit = defineEmits(['dismiss']);
</script>
<template>
  <section v-if="entries.length" class="stream-section">
    <div class="section-head">
      <h2>{{ label }}</h2>
    </div>
    <div class="stream-row" :class="{ resume: dismissible, single: entries.length === 1 }">
      <article
        v-for="{ show, index, item, position, progress, recentCount } in entries"
        :key="episodeHref(show, index, item, position)"
        class="tile-wrap"
      >
        <RouterLink :to="episodeHref(show, index, item, position)" class="stream-tile" data-tv>
          <div class="tile-art">
            <UiIcon name="image" class="fallback-art" /><img
              v-if="item.thumbnail || show.image"
              :src="item.thumbnail || show.image"
              alt=""
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
              @error="$event.target.hidden = true"
            /><span class="tile-play"><UiIcon name="play" /></span>
          </div>
          <span class="stream-caption"
            ><strong dir="auto">{{ show.title }}</strong
            ><span dir="auto">{{ item.title }}</span>
            <small v-if="recentCount > 1" class="recent-count">{{ recentCount }} حلقات حديثة</small>
            <template v-if="isPartial(progress)">
              <small>{{
                progress.duration
                  ? 'متبقٍ ' + formatTime(Math.max(0, progress.duration - progress.seconds))
                  : 'توقفت عند ' + formatTime(progress.seconds)
              }}</small>
              <progress
                v-if="percent(progress) !== null"
                class="ui-progress"
                :value="percent(progress)"
                max="100"
                aria-label="تقدّم الحلقة"
              />
            </template>
          </span> </RouterLink
        ><button
          v-if="dismissible"
          class="dismiss-button"
          type="button"
          aria-label="إخفاء من متابعة المشاهدة"
          @click="emit('dismiss', show)"
          data-tv
        >
          <UiIcon name="close" />
        </button>
        <RouterLink v-if="recentCount > 1" :to="animeHref(show, index)" class="recent-series" data-tv>كل الحلقات <UiIcon name="list" /></RouterLink>
      </article>
    </div>
  </section>
</template>
<style scoped>
.stream-row {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: calc((100% - 2.7rem) / 4);
  gap: 0.9rem;
  overflow-x: auto;
  padding: 5px 5px 10px;
  scroll-snap-type: x proximity;
  scrollbar-color: var(--line) transparent;
}
.tile-wrap {
  min-width: 0;
  position: relative;
  scroll-snap-align: start;
}
.tile-wrap .recent-series { display: flex; align-items: center; justify-content: space-between; min-height: 44px; padding: 0.4rem 0.7rem; font-size: 0.8rem; color: var(--muted); text-decoration: none; border: 1px solid var(--line); border-radius: 0 0 var(--radius) var(--radius); }
.tile-wrap:has(.recent-series) { display: flex; flex-direction: column; }
.tile-wrap:has(.recent-series) .stream-tile { flex: 1; height: auto; border-radius: var(--radius) var(--radius) 0 0; }
.recent-count { color: var(--focus) !important; }
.stream-row.resume.single { grid-auto-columns: min(100%, 32rem); }
.resume.single .stream-tile { flex-direction: row; align-items: stretch; }
.resume.single .tile-art { flex: 0 0 32%; aspect-ratio: auto; min-height: 112px; }
.resume.single .stream-caption { flex: 1; align-content: center; min-width: 0; padding-inline-end: 0.7rem; }
.resume.single .dismiss-button { inset-inline-start: 0.35rem; top: 0.35rem; }
.stream-tile {
  height: 100%;
}
.dismiss-button {
  position: absolute;
  top: 0.5rem;
  inset-inline-start: 0.5rem;
  width: 44px;
  height: 44px;
  border: 1px solid #ffffff70;
  border-radius: 50%;
  background: #0c0b0cd9;
  color: #fff;
  display: grid;
  place-items: center;
}
.stream-tile {
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  overflow: hidden;
  text-decoration: none;
  transition:
    transform var(--transition),
    border-color var(--transition);
}
.tile-art {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 16/9;
  overflow: hidden;
  background: var(--raised);
}
.tile-art img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 28%;
}
.fallback-art {
  color: var(--muted);
  font-size: 1.8rem;
}
.tile-play {
  display: grid;
  place-items: center;
  position: absolute;
  inset-inline-end: 0.65rem;
  bottom: 0.65rem;
  width: 36px;
  height: 36px;
  background: #0c0b0cbd;
  border: 1px solid #ffffff70;
  border-radius: 50%;
  color: #fff;
}
.stream-caption {
  display: grid;
  gap: 0.35rem;
  padding: 0.8rem;
}
.stream-caption strong,
.stream-caption span {
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.stream-caption span,
.stream-caption small {
  color: var(--muted);
  font-size: 0.82rem;
}
.stream-tile:hover,
.stream-tile:focus-visible {
  border-color: var(--accent);
  transform: translateY(-2px);
}
@media (max-width: 60rem) {
  .stream-row {
    grid-auto-columns: calc((100% - 1.8rem) / 3);
  }
}
@media (max-width: 38rem) {
  .stream-row {
    grid-auto-columns: calc((100% - 0.65rem) / 2);
    gap: 0.65rem;
  }
  .stream-caption {
    padding: 0.55rem;
    gap: 0.22rem;
  }
  .stream-row:not(.resume) { grid-auto-columns: minmax(10rem, 43%); }
  .tile-art { aspect-ratio: 2/1; }
  .resume.single .tile-art { flex-basis: 30%; }
  .resume.single .stream-caption { padding: 0.6rem; }
  .recent-series { min-height: 44px; }
  .dismiss-button { top: 0.25rem; inset-inline-start: 0.25rem; }
}
</style>

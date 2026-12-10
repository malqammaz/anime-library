<script setup>
import { episodeHref } from '../routing.js';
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
    <div class="stream-row">
      <article
        v-for="{ show, index, item, position, progress } in entries"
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
              referrerpolicy="no-referrer"
              @error="$event.target.hidden = true"
            /><span class="tile-play"><UiIcon name="play" /></span>
          </div>
          <span class="stream-caption"
            ><strong dir="auto">{{ show.title }}</strong
            ><span dir="auto">{{ item.title }}</span>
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
.tile-wrap .stream-tile {
  height: 100%;
}
.dismiss-button {
  position: absolute;
  top: 0.5rem;
  inset-inline-start: 0.5rem;
  width: 36px;
  height: 36px;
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
    padding: 0.6rem;
  }
}
</style>

<script setup>
import {episodeHref} from '../routing.js';
defineProps({label: String, entries: Array});
</script>

<template>
<section v-if="entries.length" class="stream-section">
            <h2>{{ label }}</h2>
            <div class="stream-row">
              <RouterLink v-for="{show,index,item,position} in entries" :key="episodeHref(show,index,item,position)" class="stream-tile" :to="episodeHref(show,index,item,position)" data-tv>
                <img v-if="show.image" :src="show.image" alt="" loading="lazy" referrerpolicy="no-referrer" @error="$event.target.hidden = true">
                <span class="stream-caption"><strong dir="auto">{{ show.title }}</strong><span>{{ item.title }}</span></span>
              </RouterLink>
            </div>
          </section>
</template>

<style scoped>
.stream-row { grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr)); }
.stream-tile { position: relative; display: block; aspect-ratio: 16 / 9; overflow: hidden; }
.stream-tile img { object-position: center 28%; }
.stream-caption { position: absolute; inset: auto 0 0; display: grid; gap: .2rem; padding: 1.8rem .7rem .65rem; background: linear-gradient(transparent, #0c0b0c 68%); }
.stream-row { display: grid; gap: .9rem; }
.stream-tile { color: var(--text); background: var(--surface); text-decoration: none; border-radius: .8rem; }
.stream-tile img { width: 100%; height: 100%; object-fit: cover; }
.stream-caption strong { overflow-wrap: anywhere; }
.stream-caption span { color: var(--muted); font-size: .85rem; }
.stream-tile { border: 1px solid var(--line); }
.stream-tile:hover, .stream-tile:focus-visible { border-color: var(--accent); }
.stream-tile:focus-visible .stream-caption { background: linear-gradient(transparent, #191719 62%); }
@media (max-width: 38rem) { .stream-row { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .65rem; } }
</style>

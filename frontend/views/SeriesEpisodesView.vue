<script setup>
import {episodeKey} from '../../watch-history.js';
defineProps({episodes: Array, anime: Object, animeIndex: Number, episodeHref: Function, busy: Boolean, watchReady: Boolean, isWatched: Function});
const emit = defineEmits(['set-watched']);
</script>

<template>
<div class="stream-links">
            <div v-for="{item,position} in episodes" :key="position" class="stream-episode">
              <a :href="episodeHref(anime,animeIndex,item,position)" class="stream-entry" data-tv>{{ item.title }}</a>
              <button type="button" :disabled="busy || !watchReady" :aria-pressed="isWatched(anime,item)" @click="emit('set-watched', episodeKey(anime,item), !isWatched(anime,item))" data-tv>{{ isWatched(anime,item) ? '✓ تمت المشاهدة' : 'وضع علامة كمُشاهد' }}</button>
            </div>
          </div>
</template>

<script setup>
import {assetOf} from '../composables/useEpisodePlayer.js';
defineProps({sources: Array});
const emit = defineEmits(['play']);
</script>

<template>
<div class="stream-links">
            <a v-for="link in sources" :key="link.url" :href="link.url" :aria-haspopup="assetOf(link) ? 'dialog' : undefined" class="stream-entry" @click="emit('play', $event, link)" data-tv>
              <strong dir="auto">{{ link.name }}</strong><span>{{ link.quality }}</span>
            </a>
          </div>
</template>

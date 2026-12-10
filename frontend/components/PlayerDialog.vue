<script setup>
import {ref} from 'vue';

defineProps({idle: Boolean, playerUrl: String});
defineEmits(['close', 'show-controls']);
const dialog = ref(null);
const frame = ref(null);
defineExpose({dialog, frame});
</script>

<template>
  <dialog id="video-dialog" ref="dialog" :class="{'controls-idle':idle}" aria-label="مشغّل الحلقة" @close="$emit('close')">
    <button id="close-player" type="button" aria-label="إغلاق المشغّل" autofocus @focus="$emit('show-controls')" @click="dialog.close()">×</button>
    <iframe id="video-frame" ref="frame" :src="playerUrl || undefined" title="مشغّل فيديو الحلقة" allow="autoplay; fullscreen" allowfullscreen></iframe>
  </dialog>
</template>

<style scoped>
#video-dialog { width: min(57rem, calc(100% - 1.5rem), calc((100dvh - 1.5rem) * 16 / 9)); max-height: calc(100dvh - 1.5rem); border: 1px solid var(--line); border-radius: 1rem; position: fixed; inset: 0; margin: auto; overflow: hidden; padding: 0; background: #090a10; color: var(--text); }
:global(html:has(#video-dialog[open])) { overflow: hidden; }
#video-dialog::backdrop { background: #080910c9; }
#video-frame { display: block; width: 100%; aspect-ratio: 16 / 9; border: 0; background: black; }
#close-player {
  position: absolute;
  top: .5rem;
  right: .5rem;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  padding: 0;
  border-radius: 50%;
  background: transparent;
  border: 0;
  text-shadow: 0 1px 5px #000;
  color: #fff;
  font-size: 2.5rem;
  line-height: 1;
}
#close-player:hover { background: transparent; }
@media (prefers-reduced-motion: no-preference) {
  #close-player { transition: opacity .18s ease; }
}
#video-dialog.controls-idle #close-player:not(:focus-visible) { opacity: 0; pointer-events: none; }
</style>

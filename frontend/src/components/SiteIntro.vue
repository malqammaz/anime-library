<script setup>
import {onMounted, ref} from 'vue';

const visible = ref(false);
const icon = import.meta.env.BASE_URL + 'site-icon.svg';
onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try {
    const key = 'anime-library-intro-v1';
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    visible.value = true;
  } catch {
    // Keep the page available when session storage is blocked.
  }
});
</script>

<template>
  <div v-if="visible" class="site-intro" aria-hidden="true" @animationend.self="visible = false">
    <img :src="icon" alt="" width="88" height="88">
    <span>مكتبتي</span>
  </div>
</template>

<style scoped>
.site-intro {
  position: fixed;
  z-index: 5;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: .75rem;
  pointer-events: none;
  background: radial-gradient(ellipse at center, #30151a, var(--background) 58%);
  color: var(--text);
  font-size: 1.8rem;
  font-weight: 800;
  animation: clear-intro .9s ease both;
}
.site-intro img { animation: reveal-icon .6s cubic-bezier(.2,.75,.2,1) both; }
@keyframes reveal-icon {
  from { opacity: 0; transform: translateY(12px) scale(.8); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes clear-intro {
  0%, 68% { opacity: 1; }
  100% { opacity: 0; }
}
@media (prefers-reduced-motion: reduce) { .site-intro { display: none; } }
</style>

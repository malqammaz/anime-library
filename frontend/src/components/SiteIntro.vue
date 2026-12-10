<script setup>
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

const visible = ref(false);
const router = useRouter();
const icon = import.meta.env.BASE_URL + 'site-icon.svg';
onMounted(async () => {
  await router.isReady();
  if (
    router.currentRoute.value.name !== 'home' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return;
  visible.value = true;
});
</script>

<template>
  <div v-if="visible" class="site-intro" aria-hidden="true" @animationend.self="visible = false">
    <img :src="icon" alt="" width="88" height="88" />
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
  gap: 0.75rem;
  pointer-events: none;
  background: radial-gradient(ellipse at center, #30151a, var(--background) 58%);
  color: var(--text);
  font-size: 1.8rem;
  font-weight: 800;
  animation: clear-intro 0.75s ease both;
}
.site-intro img {
  animation: reveal-icon 0.35s cubic-bezier(0.2, 0.75, 0.2, 1) both;
}
@keyframes reveal-icon {
  from {
    opacity: 0;
    transform: translateY(12px) scale(0.8);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
@keyframes clear-intro {
  0%,
  50% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .site-intro {
    display: none;
  }
}
</style>

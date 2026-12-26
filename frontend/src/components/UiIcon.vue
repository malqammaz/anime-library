<script setup>
defineProps({ name: String });
const paths = {
  heart:
    'M20.8 8.6c0 4.2-8.8 10.4-8.8 10.4S3.2 12.8 3.2 8.6A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 8.8 1.8Z',
  close: 'm6 6 12 12M18 6 6 18',
  settings:
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
  play: 'M9 5v14l11-7z',
  search: 'm21 21-4.5-4.5M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  circle: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  check: 'm5 12 4 4L19 6',
  calendar: 'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 14h2m4 0h2m-8 3h2',
  home: 'm3 10 9-7 9 7v10H3zM9 20v-7h6v7',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  external: 'M13 5h6v6M19 5l-9 9M19 13v6H5V5h6',
  monitor: 'M3 4h18v14H3zM8 22h8M9 8v6l5-3z',
  server: 'M3 4h18v6H3zM3 14h18v6H3zM7 7h.01M7 17h.01',
  next: 'M5 12h14m-6-6 6 6-6 6',
  previous: 'M19 12H5m6-6-6 6 6 6',
  image: 'M3 3h18v18H3zM3 16l5-5 4 4 3-3 6 6M15 8h.01',
};
</script>
<template>
  <svg
    class="ui-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="paths[name] || paths.play" />
  </svg>
</template>

import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  base: '/anime-library/',
  plugins: [vue()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        latest: fileURLToPath(new URL('./latest-episodes.html', import.meta.url)),
        player: fileURLToPath(new URL('./video-player.html', import.meta.url)),
      },
    },
  },
})

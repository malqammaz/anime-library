import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import vue from '@vitejs/plugin-vue';

const root = fileURLToPath(new URL('../', import.meta.url));
export default defineConfig({
  root,
  base: './',
  plugins: [vue()],
  resolve: {alias: {vue: fileURLToPath(new URL('./node_modules/vue/dist/vue.runtime.esm-bundler.js', import.meta.url))}},
  build: {
    rollupOptions: {
      input: Object.fromEntries(['index', 'latest-episodes', 'video-player'].map(name => [
        name, fileURLToPath(new URL('../' + name + '.html', import.meta.url)),
      ])),
    },
  },
});

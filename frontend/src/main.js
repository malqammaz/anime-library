import './fonts.js';
import { createApp } from 'vue';
import App from './App.vue';
import router from './router';
import './catalog.css';

createApp(App).use(router).mount('#app');
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () =>
    navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {}),
  );

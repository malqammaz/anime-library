import { createRouter, createWebHistory } from 'vue-router';
import CatalogView from '../views/CatalogView.vue';

const series = () => import('../views/SeriesEpisodesView.vue');
const episode = () => import('../views/EpisodeSourcesView.vue');
const settings = () => import('../views/SettingsView.vue');

// GitHub Pages serves 404.html for direct links to client-side routes.
const base = import.meta.env.BASE_URL;
const url = new URL(location.href);
const forwarded = url.searchParams.get('__route');
if (forwarded) {
  const target = new URL(forwarded, url.origin);
  if (target.origin === url.origin && target.pathname.startsWith(base)) {
    history.replaceState(history.state, '', target.pathname + target.search + target.hash);
  }
} else {
  const legacy = url.hash.replace(/^#\/?/, '/');
  if (/^\/(?:anime(?:-id)?\/)/.test(legacy)) {
    history.replaceState(history.state, '', base + legacy.slice(1) + url.search);
  }
}

const router = createRouter({
  history: createWebHistory(base),
  routes: [
    { path: '/', name: 'home', component: CatalogView },
    { path: '/settings', name: 'settings', component: settings },
    { path: '/anime/:index', alias: '/anime-id/:index', name: 'series', component: series },
    {
      path: '/anime/:index/episode/:episode',
      alias: '/anime-id/:index/episode/:episode',
      name: 'episode',
      component: episode,
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});

export default router;

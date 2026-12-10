import { createRouter, createWebHashHistory } from 'vue-router'
import CatalogView from '../views/CatalogView.vue'

const series = () => import('../views/SeriesEpisodesView.vue')
const episode = () => import('../views/EpisodeSourcesView.vue')

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'home', component: CatalogView },
    { path: '/anime/:index', alias: '/anime-id/:index', name: 'series', component: series },
    { path: '/anime/:index/episode/:episode', alias: '/anime-id/:index/episode/:episode', name: 'episode', component: episode },
    { path: '/latest', name: 'latest', component: () => import('../views/LatestEpisodesView.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

export default router

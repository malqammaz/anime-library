import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import '../../style.css'
import './catalog.css'

const legacyHash = window.location.hash
if (legacyHash.startsWith('#anime/') || legacyHash.startsWith('#anime-id/')) {
  window.history.replaceState(window.history.state, '', '#/' + legacyHash.slice(1))
}
createApp(App).use(router).mount('#app')

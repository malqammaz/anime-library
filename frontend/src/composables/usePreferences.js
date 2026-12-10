import { shallowRef, onMounted, onUnmounted } from 'vue';
import {
  readPreferences,
  updatePreferences,
  preferenceKey,
  toggleValue,
} from '../utils/preferences.js';
export function usePreferences() {
  const preferences = shallowRef(readPreferences());
  function refresh() {
    preferences.value = readPreferences();
  }
  function save(patch) {
    preferences.value = updatePreferences(patch);
  }
  function toggleFavorite(key) {
    save({ favorites: toggleValue(preferences.value.favorites, key) });
  }
  function dismiss(key) {
    save({ dismissed: [...preferences.value.dismissed, key] });
  }
  function restore(key) {
    save({ dismissed: preferences.value.dismissed.filter((v) => v !== key) });
  }
  const storage = (event) => {
    if (event.key === preferenceKey || event.key === null) refresh();
  };
  onMounted(() => {
    window.addEventListener('storage', storage);
    window.addEventListener('focus', refresh);
  });
  onUnmounted(() => {
    window.removeEventListener('storage', storage);
    window.removeEventListener('focus', refresh);
  });
  return { preferences, save, toggleFavorite, dismiss, restore, refresh };
}

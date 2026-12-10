import { shallowRef, ref, onMounted, onUnmounted } from 'vue';
import { readPreferences, updatePreferences, syncPreferences, subscribePreferences, toggleValue } from '../utils/preferences.js';

export function usePreferences() {
  const preferences = shallowRef(readPreferences());
  const preferenceError = ref('');
  let unsubscribe, poll, refreshing;
  function refresh() {
    if (refreshing) return refreshing;
    refreshing = syncPreferences().then(ok => {
      preferences.value = readPreferences();
      preferenceError.value = ok ? '' : 'تعذّرت مزامنة الإعدادات المشتركة. ستتم إعادة المحاولة.';
    }).finally(() => { refreshing = undefined; });
    return refreshing;
  }
  function save(patch) {
    preferences.value = updatePreferences(patch);
    void refresh();
  }
  function toggleFavorite(key) { save({ favorites: toggleValue(readPreferences().favorites, key) }); }
  function dismiss(key) { save({ dismissed: [...readPreferences().dismissed, key] }); }
  function restore(key) { save({ dismissed: readPreferences().dismissed.filter(v => v !== key) }); }
  onMounted(() => {
    unsubscribe = subscribePreferences(value => { preferences.value = value; });
    window.addEventListener('online', refresh);
    poll = setInterval(() => { if (!document.hidden) void refresh(); }, 30000);
  });
  onUnmounted(() => { unsubscribe?.(); clearInterval(poll); window.removeEventListener('online', refresh); });
  return { preferences, preferenceError, save, toggleFavorite, dismiss, restore, refresh };
}

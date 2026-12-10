import {ref, shallowRef} from 'vue';
import {createSharedWatchHistory} from '../../../shared-watch-history.js';

export function useWatchHistory() {
  const watchError = ref('');
  const watched = shallowRef(new Set());
  const busy = ref(false);
  const watchReady = ref(false);
  const history = createSharedWatchHistory();
  async function syncHistory(key, value) {
    if (busy.value) return false;
    busy.value = true;
    try {
      if (key) await history.set(key, value);
      watched.value = new Set(await history.load());
      watchReady.value = true;
      watchError.value = '';
      return true;
    } catch {
      watchError.value = 'تعذّر تحديث سجل المشاهدة. حاول مجددًا.';
      return false;
    } finally {
      busy.value = false;
    }
  }

  return {watchError, watched, busy, watchReady, syncHistory};
}

import { ref, shallowRef, onMounted, onUnmounted } from 'vue';
import { createSharedWatchHistory } from '../../../shared-watch-history.js';
import {
  readWatchCache,
  writeWatchCache,
  readWatchQueue,
  writeWatchQueue,
  applyWatchChanges,
  enqueueWatch,
} from '../utils/watchQueue.js';
export function useWatchHistory() {
  const watchError = ref(''),
    busy = ref(false),
    watchReady = ref(true);
  let base = new Set(readWatchCache()),
    queue = readWatchQueue(),
    active,
    refreshRequested = false,
    retryTimer;
  const watched = shallowRef(applyWatchChanges(base, queue));
  const history = createSharedWatchHistory();
  function publish() {
    watched.value = applyWatchChanges(base, queue);
    writeWatchQueue(queue);
  }
  function retry() {
    clearTimeout(retryTimer);
    if (queue.length) retryTimer = setTimeout(() => void drain(), 15000);
  }
  async function drain() {
    if (active) {
      refreshRequested = true;
      return active;
    }
    clearTimeout(retryTimer);
    busy.value = true;
    active = (async () => {
      do {
        refreshRequested = false;
        try {
          while (queue.length) {
            const item = queue[0];
            await history.set(item, item.watched);
            base = applyWatchChanges(base, [item]);
            writeWatchCache(base);
            queue = queue.filter((e) => e !== item);
            publish();
          }
          base = new Set(await history.load());
          writeWatchCache(base);
          publish();
          watchError.value = '';
        } catch {
          watchError.value = queue.length
            ? 'حُفظ سجل المشاهدة على الجهاز، وستتم المزامنة عند عودة الاتصال.'
            : 'تعذّر تحديث سجل المشاهدة.';
          break;
        }
      } while (queue.length || refreshRequested);
    })().finally(() => {
      active = undefined;
      busy.value = false;
      retry();
    });
    return active;
  }
  function syncHistory(identity, value) {
    if (identity) {
      queue = enqueueWatch(queue, identity, value);
      publish();
      void drain();
      return Promise.resolve(true);
    }
    return drain();
  }
  const online = () => void drain();
  onMounted(() => window.addEventListener('online', online));
  onUnmounted(() => {
    clearTimeout(retryTimer);
    window.removeEventListener('online', online);
  });
  return { watchError, watched, busy, watchReady, syncHistory };
}

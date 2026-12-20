import { watch, onMounted, onUnmounted } from 'vue';

export function useEpisodeAlerts(library, currentRoute, loadCatalog) {
  let poll;
  let lastOrder;
  watch(
    library,
    (value) => {
      if (!value.anime.length) return;
      const entries = value.anime.flatMap((show) =>
        show.episodes.filter((e) => e.addedOrder).map((e) => ({ show, e })),
      );
      const fresh = entries.filter(({ e }) => e.addedOrder > lastOrder);
      lastOrder = Math.max(lastOrder || 0, ...entries.map(({ e }) => e.addedOrder));
      if (
        fresh.length &&
        localStorage.getItem('episode-alerts') === 'yes' &&
        window.Notification?.permission === 'granted'
      ) {
        const body = [...new Set(fresh.map(({ show }) => show.title))].slice(0, 4).join('، ');
        const title = 'حلقات جديدة: ' + fresh.length;
        if (navigator.serviceWorker?.controller) {
          navigator.serviceWorker.ready
            .then((reg) => reg.showNotification(title, { body, tag: 'new-episodes' }))
            .catch(() => {});
        } else {
          try {
            new Notification(title, { body });
          } catch {
            /* unsupported */
          }
        }
      }
    },
    { immediate: true },
  );
  onMounted(() => {
    poll = setInterval(() => {
      if (currentRoute.name !== 'episode') void loadCatalog();
    }, 300000);
  });
  onUnmounted(() => clearInterval(poll));
}

import { ref } from 'vue';

export function useCollectionFilter() {
  const query = ref('');
  const order = ref('');

  function filter(items) {
    const search = query.value.trim().toLowerCase();
    const matches = items.filter((item) => item.search.toLowerCase().includes(search));
    return order.value
      ? matches.sort((a, b) => a.name.localeCompare(b.name, 'ar', { numeric: true }))
      : matches;
  }

  return { query, order, filter };
}

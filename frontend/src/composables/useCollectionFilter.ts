import { ref } from 'vue';
interface Searchable { name: string; search: string }
const nameOrder = new Intl.Collator('ar', { numeric: true });
export function useCollectionFilter() {
  const query = ref(''), order = ref('');
  function filter<T extends Searchable>(items: readonly T[]): T[] {
    const search = query.value.trim().toLowerCase();
    const matches = items.filter(item => item.search.toLowerCase().includes(search));
    return order.value ? matches.sort((a, b) => nameOrder.compare(a.name, b.name)) : matches;
  }
  return { query, order, filter };
}

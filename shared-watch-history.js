const endpoint = 'https://kkeccyhbpwevqfxpvuek.supabase.co/rest/v1/rpc/public_watch_history';
const publishableKey = 'sb_publishable_zn3FKbm7i5U3qX4m399n2g_3W7Wc1xu';

export function createSharedWatchHistory(fetchImpl = fetch) {
  async function request(parameters) {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {apikey: publishableKey, 'Content-Type': 'application/json'},
      body: JSON.stringify(parameters),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('تعذّر الاتصال بسجل المشاهدة المشترك.');
    return response.json();
  }

  return {
    async load() {
      const keys = await request({});
      if (!Array.isArray(keys) || keys.some(key => typeof key !== 'string')) {
        throw new Error('تعذّرت قراءة سجل المشاهدة.');
      }
      return keys;
    },
    async set(episode, watched) {
      if (await request({episode, watched}) !== watched) throw new Error('تعذّر تأكيد الحفظ.');
    },
  };
}

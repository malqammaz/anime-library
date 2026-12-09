const project = 'https://kkeccyhbpwevqfxpvuek.supabase.co';
const publicKey = 'sb_publishable_zn3FKbm7i5U3qX4m399n2g_3W7Wc1xu';

export function createCatalogDatabase({apiKey = publicKey, token, fetchImpl = fetch} = {}) {
  async function call(path, payload) {
    const response = await fetchImpl(project + path, {
      method: 'POST',
      headers: {
        apikey: apiKey,
        'Content-Type': 'application/json',
        ...(token && {Authorization: 'Bearer ' + token}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      throw Object.assign(new Error('تعذّر الاتصال بقاعدة بيانات المكتبة (' + response.status + ').'), {status: response.status});
    }
    return response.json();
  }

  return {
    maintain: (operation, confirmation) => call('/rest/v1/rpc/maintain_anime_catalog', {operation, confirmation}),
    load: () => call('/rest/v1/rpc/read_relational_catalog', {}),
    async save(document, revision) {
      const next = await call('/rest/v1/rpc/save_relational_catalog', {expected_revision: revision, document});
      if (next === null) throw Object.assign(new Error('تغيّرت المكتبة. أعد تحميلها قبل الحفظ.'), {status: 409});
      return next;
    },
  };
}

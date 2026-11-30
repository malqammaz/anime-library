import {enableSupabase, supabaseUrl, supabasePublishableKey} from './catalog-config.js';

export const useSupabase = enableSupabase;

export function createCatalogClient({url, apiKey, accessToken = '', fetchImpl = fetch}) {
  async function request(path, {method = 'GET', body, headers} = {}) {
    const response = await fetchImpl(new URL(path, url), {
      method,
      headers: {
        apikey: apiKey,
        ...(accessToken && {Authorization: 'Bearer ' + accessToken}),
        ...(body !== undefined && {'Content-Type': 'application/json'}),
        ...headers,
      },
      ...(body !== undefined && {body: JSON.stringify(body)}),
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) {
      throw Object.assign(new Error('تعذّر الاتصال بخدمة المكتبة (' + response.status + ').'), {status: response.status});
    }
    return response.json();
  }

  const table = '/rest/v1/anime_catalog';
  return {
    async load() {
      const rows = await request(table + '?id=eq.1&select=document,revision');
      const row = rows[0];
      if (!row || !Array.isArray(row.document?.anime) || !Number.isSafeInteger(row.revision)) {
        throw new Error('لم تُهيَّأ بيانات المكتبة في Supabase.');
      }
      return row;
    },
    async save(document, revision) {
      if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('رقم إصدار المكتبة غير صالح.');
      const rows = await request(table + '?id=eq.1&revision=eq.' + revision + '&select=revision', {
        method: 'PATCH',
        headers: {Prefer: 'return=representation'},
        body: {document, revision: revision + 1},
      });
      if (!rows.length) {
        throw Object.assign(new Error('تغيّرت المكتبة أو لا تملك صلاحية التعديل. أعد تحميل المكتبة.'), {status: 409});
      }
      return rows[0].revision;
    },
    signIn(email, password) {
      return request('/auth/v1/token?grant_type=password', {method: 'POST', body: {email, password}});
    },
    isAdmin() {
      return request('/rest/v1/rpc/is_anime_catalog_admin', {method: 'POST', body: {}});
    },
  };
}

export const browserCatalog = accessToken => createCatalogClient({
  url: supabaseUrl, apiKey: supabasePublishableKey, accessToken,
});

import {supabaseUrl} from '../catalog-config.js';
import {createCatalogClient} from '../supabase-catalog.js';

export function workflowCatalog() {
  const apiKey = process.env.SUPABASE_CATALOG_SECRET;
  if (!apiKey) throw new Error('Set SUPABASE_CATALOG_SECRET in GitHub Actions.');
  return createCatalogClient({
    url: supabaseUrl,
    apiKey,
    accessToken: apiKey.startsWith('eyJ') ? apiKey : '',
  });
}

export function catalogRequest(catalog) {
  return async (method, body) => {
    if (method === 'GET') {
      const {document, revision} = await catalog.load();
      return {encoding: 'base64', content: Buffer.from(JSON.stringify(document)).toString('base64'), sha: String(revision)};
    }
    return catalog.save(JSON.parse(Buffer.from(body.content, 'base64').toString('utf8')), Number(body.sha));
  };
}

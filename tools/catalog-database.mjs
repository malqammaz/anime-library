import {createCatalogDatabase} from '../catalog-database.js';

export function workflowDatabase() {
  const apiKey = process.env.SUPABASE_CATALOG_SECRET;
  if (!apiKey) throw new Error('Set SUPABASE_CATALOG_SECRET in GitHub Actions.');
  return createCatalogDatabase({apiKey, token: apiKey.startsWith('eyJ') ? apiKey : undefined});
}

export function workflowCatalogRequest(database) {
  return async (method, body) => {
    if (method === 'GET') {
      const record = await database.load();
      if (!record) throw new Error('Seed the Supabase catalog before running sync.');
      return {
        encoding: 'base64',
        content: Buffer.from(JSON.stringify(record.document)).toString('base64'),
        sha: String(record.revision),
      };
    }
    return database.save(JSON.parse(Buffer.from(body.content, 'base64').toString('utf8')), Number(body.sha));
  };
}

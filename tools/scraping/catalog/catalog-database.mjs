import {createCatalogDatabase} from '../../../catalog-database.js';

export function workflowDatabase() {
  const apiKey = process.env.SUPABASE_CATALOG_SECRET;
  if (!apiKey) throw new Error('Set SUPABASE_CATALOG_SECRET in GitHub Actions.');
  return createCatalogDatabase({apiKey, token: apiKey.startsWith('eyJ') ? apiKey : undefined});
}

export async function loadWorkflowCatalog(database) {
  const record = await database.load();
  if (!record) throw new Error('Initialize the Supabase catalog before running sync.');
  if (!Array.isArray(record.document?.anime) || !Number.isSafeInteger(record.revision)) {
    throw new Error('Invalid Supabase catalog response.');
  }
  return record;
}

import {callRpc} from '../../../supabase-client.js';
export function workflowRpc(name, body) {
  const apiKey = process.env.SUPABASE_CATALOG_SECRET;
  if (!apiKey) throw Error('Missing catalog credentials');
  return callRpc(name, body, {apiKey, token: apiKey.startsWith('eyJ') ? apiKey : undefined, timeout: 30000});
}

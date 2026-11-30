import {appendFile} from 'node:fs/promises';
import {useSupabase} from '../supabase-catalog.js';
import {workflowCatalog} from './catalog-storage.mjs';

if (useSupabase) {
  const catalog = workflowCatalog();
  const {document, revision} = await catalog.load();
  if (document.anime.length) await catalog.save({anime: []}, revision);
}
await appendFile(process.env.GITHUB_OUTPUT, 'supabase=' + useSupabase + '\n');

import {readFile} from 'node:fs/promises';
import {workflowDatabase} from './catalog-database.mjs';

const database = workflowDatabase();
if (!await database.load()) {
  const document = JSON.parse(await readFile(new URL('../library.json', import.meta.url), 'utf8'));
  await database.save(document, 0);
  console.log('Imported ' + document.anime.length + ' anime into Supabase.');
}

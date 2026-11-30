import {readFile, writeFile} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
import {workflowDatabase} from './catalog-database.mjs';

const record = await workflowDatabase().load();
if (!Array.isArray(record?.document?.anime)) throw new Error('Cannot export an uninitialized catalog.');

const filename = new URL('../library.json', import.meta.url);
const snapshot = {
  ...record.document,
  anime: record.document.anime.map(({catalogId, ...anime}) => anime),
};
const previous = JSON.parse(await readFile(filename, 'utf8'));
if (!isDeepStrictEqual(previous, snapshot)) {
  await writeFile(filename, JSON.stringify(snapshot, null, 2) + '\n');
  console.log('Refreshed the catalog snapshot from Supabase.');
}

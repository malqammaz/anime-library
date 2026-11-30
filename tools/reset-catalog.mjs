import {workflowDatabase} from './catalog-database.mjs';

const database = workflowDatabase();
const current = await database.load();
if (!current) throw new Error('Catalog has not been initialized.');
if (current.document.anime.length) await database.save({anime: []}, current.revision);

import {workflowDatabase} from './scraping/catalog/catalog-database.mjs';

const {CATALOG_OPERATION: operation, CATALOG_CONFIRMATION: confirmation} = process.env;
if (!['reset', 'restore'].includes(operation) || confirmation !== operation.toUpperCase() + ' CATALOG') {
  throw new Error('Enter RESET CATALOG or RESTORE CATALOG for the selected operation.');
}
const revision = await workflowDatabase().maintain(operation, confirmation);
console.log(`Catalog ${operation} completed at revision ${revision}.`);

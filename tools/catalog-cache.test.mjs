import test from 'node:test';
import assert from 'node:assert/strict';
import {readCatalogCache, writeCatalogCache, decodeCatalog, validRevision, catalogCacheKey, legacyCatalogCacheKey} from '../frontend/src/utils/catalogCache.ts';
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};};
const document={anime:[{title:'Fixture',episodes:[]}]};
test('versioned catalog cache retains revision and normalized library',()=>{const s=storage();const snapshot=decodeCatalog({revision:3,document});writeCatalogCache(s,snapshot);assert.deepEqual(readCatalogCache(s),snapshot);});
test('invalid cache falls back to older cache without assuming a revision',()=>{const s=storage();s.setItem(catalogCacheKey,'broken');s.setItem(legacyCatalogCacheKey,JSON.stringify(document));assert.equal(readCatalogCache(s).revision,null);assert.equal(readCatalogCache(s).document.anime[0].title,'Fixture');});
test('invalid remote revisions and malformed data are rejected',()=>{for(const revision of [-1,1.5,'2',null])assert.equal(validRevision(revision),false);assert.throws(()=>decodeCatalog({revision:1,document:{}}));});

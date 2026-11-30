import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {normalizeLibrary, parseLibraryRoute} from '../library-data.js';
import {createWatchHistory, episodeKey} from '../watch-history.js';
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
const source=(await readFile(new URL('../app.js',import.meta.url),'utf8'))
  .replace(/^import[^\n]+\n/gm,'')
  .replace("import('./shared-watch-history.js?v=20261130-public')", 'loadWatchModule()');
const anime={title:'Test',animeUrl:'https://yalanime.com/anime/test/',episodes:[]};
const next={title:'Other',animeUrl:'https://yalanime.com/anime/other/',episodes:[]};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function setup({loadCatalog=async()=>({document:{anime:[next]}}),
  loadWatchModule=async()=>({createSharedWatchHistory:()=>({load:async()=>[]})})}={}){
  const {document,window}=parseHTML(html);
  const storage=new Map([['anime-library-v1',JSON.stringify({anime:[anime]})]]);
  runInNewContext(source,{document,window,location:{hash:'',protocol:'https:'},URL,
    normalizeLibrary,parseLibraryRoute,createWatchHistory,episodeKey,loadWatchModule,
    createCatalogDatabase:()=>({load:loadCatalog}),
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
  });
  await tick();
  return document;
}
test('fresh database catalog overrides cached data even when watch history fails',async()=>{
  const document=await setup({loadWatchModule:async()=>{throw new Error('Offline')}});
  assert.match(document.getElementById('items').textContent,/Other/);
  assert.doesNotMatch(document.getElementById('items').textContent,/Test/);
});
test('database failure retains the cached catalog',async()=>{
  const document=await setup({loadCatalog:async()=>{throw new Error('Offline')}});
  assert.match(document.getElementById('items').textContent,/Test/);
  assert.equal(document.getElementById('message').hidden,false);
});

test('clearing a search with no matches restores the catalog',async()=>{
  const document=await setup();
  const search=document.getElementById('search');
  const items=document.getElementById('items');
  search.value='no matching title';
  search.dispatchEvent(new document.defaultView.Event('input'));
  assert.equal(items.querySelectorAll('.card').length,0);
  items.querySelector('.empty button').click();
  assert.equal(search.value,'');
  assert.match(items.querySelector('.card-link').textContent,/Other/);
});

test('latest episode links resolve by anime ID and episode number',()=>{
  const library=normalizeLibrary({anime:[anime,{...next,catalogId:9,episodes:[
    {number:'10.5',links:[]},{number:'Special / 1',links:[]},{number:10,links:[]},
  ]}]});
  assert.deepEqual(parseLibraryRoute('#anime-id/9/episode/10',library),{ai:1,ei:2});
  assert.deepEqual(parseLibraryRoute('#anime-id/9/episode/Special%20%2F%201',library),{ai:1,ei:1});
  assert.deepEqual(parseLibraryRoute('#anime-id/9/episode/99',library),{ai:1,ei:undefined});
  assert.deepEqual(parseLibraryRoute('#anime-id/9',library),{ai:1,ei:undefined});
});

test('normalizes generated Arabic labels while preserving custom titles',()=>{
  const library=normalizeLibrary({anime:[{...anime,episodes:[
    {number:2,title:'الحلقة 2',links:[{url:'https://github.com/example',label:'تحميل من GitHub'}]},
    {number:3,title:'A custom title',links:[]},
  ]}]});
  const [generated,custom]=library.anime[0].episodes;
  assert.equal(generated.title,'Episode 2');
  assert.equal(generated.links[0].label,'Download from GitHub');
  assert.equal(custom.title,'A custom title');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {syncStatus,publicIssues} from '../report.mjs';
import {discoverFallback,listEpisodes} from '../sources/anime-slayer.mjs';
import {normalizeLibrary} from '../../../library-data.js';
import {seasonRow} from '../../../frontend/src/utils/schedule.js';

test('partial episode failures warn; global, storage, and complete failures stay red',()=>{
  const issue={catalogId:1,episode:3,error:'player frame — unsupported external frame'};
  assert.equal(syncStatus([],0),'success');
  assert.equal(syncStatus([issue],1),'partial');
  assert.equal(syncStatus([issue],0),'failed');
  assert.equal(syncStatus([{...issue,fatal:true}],1),'failed');
  assert.equal(syncStatus([{error:'stopped'}],1),'failed');
});
test('403 cooldown is scoped to the configured URL, and expires',async()=>{
  const show={catalogId:77,title:'Test',episodes:[],source_urls:{anime_slayer:'https://animeslayer.to/e/test'}};
  let calls=0;
  const list=(show,end)=>listEpisodes(show,end,async()=>{calls++;return new Response('',{status:403})});
  const run=()=>discoverFallback({anime:[show]},Date.now()+10000,list,()=>{});
  await run();await run();assert.equal(calls,1);
  show.source_urls.anime_slayer+='2';await run();assert.equal(calls,2);
  show.slayer_cooldown.until=Date.now()-1;await run();assert.equal(calls,3);
});
test('only safe codes reach episode cards and resolved gaps clear',()=>{
  const sync_issues=publicIssues([{episode:12,error:'unsupported external frame https://secret.invalid/private'}]);
  assert.deepEqual(sync_issues,[{episode:12,code:'unsupported'}]);
  const show=normalizeLibrary({anime:[{catalogId:'56',title:'Tank Chair',episodes:[],sync_issues}]}).anime[0];
  assert.match(seasonRow(show,[],0).messages[0],/12/);
  show.episodes.push({number:12,links:[{url:'https://example.org/test'}]});
  assert.deepEqual(seasonRow(show,[],0).messages,[]);
});

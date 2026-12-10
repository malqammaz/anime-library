import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogRows,continueEntries,latestEntries,latestGroups,percent,formatTime,keyFor} from '../frontend/src/player/progressSummary.js';
import {episodeKey} from '../watch-history.js';

const anime = [{catalogId:'2',title:'Example',episodes:[{number:1},{number:2,addedOrder:10},{number:3,addedOrder:30}]},
  {catalogId:'3',title:'Other',episodes:[{number:1,addedOrder:20}]}];
const records = {'["2","2"]':{position_seconds:100,duration_seconds:1000,updated_at:'2026-01-01T00:00:00Z'}};
test('actual partially watched episode is prioritized over first unwatched',()=>{
  const rows=catalogRows(anime,new Set(),records);
  assert.equal(rows[0].state,'watching');
  assert.equal(continueEntries(rows)[0].item.number,2);
  assert.equal(percent(continueEntries(rows)[0].progress),10);
});
test('completed entries are not offered as partial resumes',()=>{
  const rows=catalogRows(anime,new Set(anime[0].episodes.map(ep=>episodeKey(anime[0],ep))),records);
  assert.equal(rows[0].state,'completed');
  assert.equal(continueEntries(rows).length,0);
});
test('latest episodes use real insertion order only',()=>{
  assert.deepEqual(latestEntries(catalogRows(anime,new Set(),{})).map(e=>e.item.addedOrder),[30,20,10]);
});
test('unknown duration does not invent a percentage',()=>{
  assert.equal(percent({seconds:60,duration:null}),null);
  assert.equal(formatTime(100),'1:40');
  assert.equal(keyFor(anime[0],anime[0].episodes[1]),'["2","2"]');
});

test('recent shelf groups repeated series without changing true recency',()=>{const groups=latestGroups(catalogRows(anime,new Set(),{}));assert.deepEqual(groups.map(e=>e.item.addedOrder),[30,20]);assert.deepEqual(groups.map(e=>e.recentCount),[2,1]);});

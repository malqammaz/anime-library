import test from 'node:test';
import assert from 'node:assert/strict';
import {checkpointDatabase} from '../catalog/checkpoint.mjs';
import {mergeCollected} from '../catalog/library-merge.mjs';
import {inspectInventory} from '../mirror/inventory.mjs';
import {prepareVideos} from '../mirror/video-mirror.mjs';
import {due} from '../plan.mjs';

const url = 'https://yalanime.com/anime/sample/';
const file = {name:'episode-'+'a'.repeat(64)+'.mp4', size:23, state:'uploaded', browser_download_url:'https://example.org/video'};
const library = {anime:[{catalogId:1, title:'A', source_urls:{yalanime:url},
  episodes:[{number:1, links:[{type:'github-video', url:file.browser_download_url}]}]}]};

test('partial extraction cannot create an empty episode or erase a working one', () => {
  const result = mergeCollected(library,[{catalogId:1, title:'A', originalUrl:url,
    episodes:[{number:1,error:'timeout'}, {number:2,links:[]}]}]);
  assert.deepEqual(result.library,library);
  assert.equal(due({...library.anime[0],status:'completed',total_episodes:2},Date.now()),true);
});

test('checkpoint sends only changed rows and reloads after a concurrent edit',async () => {
  const initial = {document:library,revision:1};
  let reads=0;
  const db = checkpointDatabase({load: async () => { reads++; return {...initial,revision:2}; }},
    initial, async body => {
      assert.equal(body.expected_revision,1);
      assert.deepEqual(body.changes[0].changed,[]);
      assert.equal(body.changes[0].metadata.title,'Updated');
      return null;
    });
  const doc = structuredClone((await db.load()).document);
  doc.anime[0].title='Updated';
  assert.equal(reads,0);
  await assert.rejects(db.save(doc,1),{status:409});
  assert.equal((await db.load()).revision,2);
  assert.equal(reads,1);
});

test('inventory checks state, size and release URL, including shared files', () => {
  const {report} = inspectInventory([file],{anime:[...library.anime,...library.anime]});
  assert.deepEqual(report,{files:1,bytes:23,missing:[],unused:[],invalid:[]});
  for (const change of [{size:0},{state:'starter'},{digest:'invalid'}]) {
    const item = inspectInventory([{...file,...change}],library).report;
    assert.equal(item.missing.length,1);
    assert.equal(item.invalid.length,1);
  }
});

test('a failed replacement never removes the previous release file',async () => {
  const failures=[];
  const mirror=await prepareVideos(library,{assets:[file],requests:[{anime_id:1,episode:'1'}],
    deadline:Date.now()+30000,failures,log:()=>{}});
  const doc=structuredClone(library);
  mirror.apply(doc);
  assert.equal(failures.length,1);
  assert.equal(doc.anime[0].episodes[0].links[0].url,file.browser_download_url);
});

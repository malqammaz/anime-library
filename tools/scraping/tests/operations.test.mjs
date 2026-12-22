import { normalizeLibrary } from '../../../library-data.js';
import { reconcileReleaseLinks } from '../mirror/inventory.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {checkpointDatabase} from '../catalog/checkpoint.mjs';
import {mergeCollected} from '../catalog/library-merge.mjs';
import {inspectInventory, inventoryIssues, finishedRequests} from '../mirror/inventory.mjs';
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

test('missing paused episodes are reported without scheduling automatic downloads', () => {
  const doc = structuredClone(library);
  doc.anime[0].status = 'paused';
  assert.equal(due(doc.anime[0], Date.now()), false);
  const {report} = inspectInventory([], doc);
  const issues = inventoryIssues(report, []);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].episode, 1);
  assert.deepEqual(inventoryIssues(report, issues), []);
  assert.deepEqual(inventoryIssues(report, [], {target:'2'}), []);
  assert.deepEqual(inventoryIssues(inspectInventory([file], doc).report, []), []);
});

test('only confirmed replacements finish, even with a failed sibling and an old working file', async () => {
  const doc = structuredClone(library);
  const show = doc.anime[0];
  show.episodes.push({...structuredClone(show.episodes[0]), number:2});
  const requests = [1,2].map(n => ({id:n+10, anime_id:1, episode:String(n)}));
  const failures = [], digest = 'sha256:' + 'c'.repeat(64);
  const mirror = await prepareVideos(doc, {
    requests, failures, log:()=>{}, assets:[{...file,digest}], deadline:Date.now()+30000,
    fallback:{index:new Map([[1,new Map([[1,'first'],[2,'second']])]]),
      async download(_, number) {
        if (number === 2) throw Error('Unavailable');
        return {path:'fixture', extension:'.mp4'};
      }},
    inspect:async () => ({size:file.size,digest}),
  });
  assert.equal(failures.length, 1);
  assert.equal(failures[0].episode, 2);
  const finished = () => finishedRequests(requests, new Set([1]), failures, mirror.completedRequests);
  assert.deepEqual(finished(), []);
  mirror.apply(doc);
  assert.deepEqual(finished(), [11]);
  assert.equal(show.episodes[1].links[0].url, file.browser_download_url);
  mirror.apply({anime:[]});
  assert.deepEqual(finished(), []);
});

test('changing the source keeps an existing GitHub video without downloading', async () => {
  const doc = structuredClone(library);
  doc.anime[0].source_urls.yalanime = 'https://yalanime.com/anime/new/';
  const failures = [];
  const mirror = await prepareVideos(doc, {assets:[file], failures, log:()=>{}, deadline:Date.now()+30000});
  mirror.apply(doc);
  assert.deepEqual(failures, []);
  assert.equal(doc.anime[0].episodes[0].links[0].url, file.browser_download_url);
});

test('missing release URL stays recoverable but is never sent to the player', async () => {
  const doc = structuredClone(library);
  const mirror = await prepareVideos(doc, {assets:[], failures:[], log:()=>{}, deadline:Date.now()+30000});
  mirror.apply(doc);
  const links = () => normalizeLibrary(doc).anime[0].episodes[0].links;
  assert.deepEqual(links(), []);
  assert.equal(doc.anime[0].episodes[0].links[0].url,file.browser_download_url);
  const other = {type:'media',url:'https://example.org/second.mp4'};
  doc.anime[0].episodes[0].links.push(other);
  reconcileReleaseLinks([],doc);
  assert.deepEqual(links().map(l=>l.url),[other.url]);
  reconcileReleaseLinks([file],doc);
  assert.deepEqual(links().map(l=>l.url),[file.browser_download_url,other.url]);
});

test('equivalent source paths do not overwrite another catalog entry in the queue', async () => {
  const doc=structuredClone(library);
  const second=structuredClone(doc.anime[0]);
  second.catalogId=2;
  second.source_urls.yalanime=url.slice(0,-1);
  doc.anime.push(second);
  const digest='sha256:'+'c'.repeat(64);
  const failures=[];
  const mirror=await prepareVideos(doc, {
    requests:[{id:5,anime_id:1,episode:'1'}], assets:[{...file,digest}], failures,
    deadline:Date.now()+30000, log:()=>{},
    fallback:{index:new Map([[1,new Map([[1,'first']])]]),download:async()=>({path:'mock',extension:'.mp4'})},
    inspect:async()=>({size:file.size,digest})
  });
  mirror.apply(doc);
  assert.deepEqual(failures,[]);
  assert.deepEqual([...mirror.completedRequests],[5]);
  assert.equal(second.episodes[0].links[0].url,file.browser_download_url);
});

test('orphan uploads are diagnostic, but invalid linked videos still fail their episodes', () => {
  const invalid = {...file, state:'starter', size:0};
  const orphan = inspectInventory([invalid], {anime:[]}).report;
  assert.deepEqual(orphan.invalid, [file.name]);
  assert.deepEqual(inventoryIssues(orphan, []), []);
  const broken = inspectInventory([invalid], library).report;
  assert.deepEqual(inventoryIssues(broken, []), [
    {catalogId:1, episode:1, error:'Missing GitHub Release video'},
  ]);
});

test('MEGA blocks expire and a working alternate clears a recent block', async () => {
  const doc = structuredClone(library);
  const show = doc.anime[0];
  show.source_urls.anime_slayer = 'https://animeslayer.to/e/example';
  const episode = show.episodes[0];
  episode.links = [{url:'https://mega.nz/file/abcdefgh#' + 'a'.repeat(43)}];
  let calls = 0;
  async function run(fallback) {
    const failures = [];
    const video = await prepareVideos(doc, {
      deadline:Date.now()+30000, assets:[], log:()=>{}, failures, fallback,
      download:async () => { calls++; throw Error('EBLOCKED'); },
      inspect:async () => ({size:file.size, digest:'sha256:'+'d'.repeat(64)}),
      storage:{upload:async name => ({...file,name})},
    });
    video.apply(doc);
    return failures;
  }
  await run();
  assert.equal(calls,1);
  assert.ok(episode.blockedMirrorAt);
  assert.match((await run())[0].error,/Retry after/);
  assert.equal(calls,1);
  delete episode.blockedMirrorAt;
  await run();
  assert.equal(calls,2);
  episode.blockedMirrorAt = new Date(Date.now()-25*3600000).toISOString();
  await run();
  assert.equal(calls,3);
  const issues = await run({
    index:new Map([[1,new Map([[1,'alternate']])]]),
    download:async () => ({path:'fixture', extension:'.mp4'}),
  });
  assert.equal(calls,3);
  assert.deepEqual(issues,[]);
  assert.equal(episode.links[0].type,'github-video');
  assert.equal(episode.blockedMirrorSource,undefined);
  assert.equal(episode.blockedMirrorAt,undefined);
});

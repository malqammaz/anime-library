import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DOMParser} from 'linkedom';
const source = await readFile(new URL('../sources/yalanime-collector.js',import.meta.url),'utf8');
const invoke = new (Object.getPrototypeOf(async function(){}).constructor)('document','location','DOMParser','fetch','isUploaded',source);
const base = new URL('https://yalanime.com/anime/fixture/');
const cards = (first,last) => Array.from({length:last-first+1},(_,i)=>{const n=first+i;return '<div class="show-info__ep" data-ep="'+n+'"><a href="/fixture-episode-'+n+'/">الحلقة '+n+'</a><a href="/watch/?id='+n+'">مشاهدة</a></div>';}).join('');
const markup = (pagination=true)=>'<html><head><title>Fixture</title><script>var animeProAjax = {"ajaxurl":"https://yalanime.com/wp-admin/admin-ajax.php","nonce":"fixture"};</script></head><body><a href="/unrelated-episode-99/">episode 99</a>'+(pagination?'<div class="show-info__episodes-chunks" data-anime-id="42"><button class="show-info__episodes-chunk-btn active" data-paged="1">1-50</button><button class="show-info__episodes-chunk-btn" data-paged="2">51-64</button></div>':'')+'<div id="epsGrid">'+cards(1,pagination?50:4)+'</div></body></html>';
const parse=html=>new DOMParser().parseFromString(html,'text/html');
test('discovers all 64 episodes, preferring one watch link per episode',async()=>{
  const calls=[];
  const result=await invoke(parse(markup()),base,DOMParser,async(url,options)=>{
    calls.push([url,options.method,Object.fromEntries(options.body)]);
    return {ok:true,json:async()=>({success:true,data:{html:cards(50,64)}})};
  },()=>true);
  assert.deepEqual(result.episodes.map(e=>e.number),Array.from({length:64},(_,i)=>i+1));
  assert.equal(result.episodes[63].url,'https://yalanime.com/watch/?id=64');
  assert.equal(result.pagesRead,2); assert.equal(result.truncated,false);
  assert.deepEqual(calls,[['https://yalanime.com/wp-admin/admin-ajax.php','POST',{action:'anime_pro_get_episodes_chunk',anime_id:'42',paged:'2',nonce:'fixture'}]]);
});
test('failed range preserves initial results and marks partial extraction',async()=>{
  const result=await invoke(parse(markup()),base,DOMParser,async()=>({ok:false,status:503}),()=>true);
  assert.equal(result.discovered,50);assert.equal(result.truncated,true);assert.match(result.paginationErrors[0],/503/);
});
test('unpaginated series works without any pagination request',async()=>{
  const result=await invoke(parse(markup(false)),base,DOMParser,async()=>{throw Error('unexpected request');},()=>true);
  assert.deepEqual(result.episodes.map(e=>e.number),[1,2,3,4]);assert.equal(result.truncated,false);
});

import {mergeCollected} from '../catalog/library-merge.mjs';
import {discoverFallback, listEpisodes} from '../sources/anime-slayer.mjs';
import {source as configured} from '../sources/providers.mjs';
import {prepareVideos} from '../mirror/video-mirror.mjs';

test('no title lookup or network requests for disabled and invalid providers', async () => {
  const anime = [null, '', '  ', 'https://animeslayer.to.invalid/e/a', 'https://animeslayer.to/api/search.php'].map(
    anime_slayer => ({title:'Log Horizon', source_urls:{anime_slayer}}));
  let calls = 0;
  await discoverFallback({anime}, Date.now()+10000, () => { calls++; }, () => {});
  assert.equal(calls, 0);
  assert.equal(configured({source_urls:{yalanime:null}}, 'yalanime'), null);
});

test('Slayer alone uses the exact configured page without matching titles', async () => {
  const url = 'https://animeslayer.to/e/Fixture';
  const show = {catalogId:42, title:'Different', source_urls:{anime_slayer:url}};
  const index = await discoverFallback({anime:[show]}, Date.now()+10000, (row, deadline) =>
    listEpisodes(row, deadline, async address => {
      assert.equal(address,url);
      return {ok:true,text:async()=>'<title>Example - Anime Slayer</title>const episodesData = [{title:"الحلقة 7",watchUrl:"seven"}];'};
    }), () => {});
  assert.equal(index.get(42).get(7),url+'#seven');
  assert.equal(show.title,'Different');
});

test('same title cannot redirect a merge or overwrite provider edits', () => {
  const urls = {yalanime:base.href, anime_slayer:null, future:'keep'};
  const anime = [1,2].map(catalogId => ({catalogId,title:'Same',source_urls:urls,episodes:[]}));
  const result = {catalogId:2,title:'Same',originalUrl:base.href,episodes:[{number:3}]};
  const {library} = mergeCollected({anime},[result]);
  assert.deepEqual(library.anime.map(a=>a.episodes.length),[0,1]);
  assert.deepEqual(library.anime[1].source_urls,urls);
  assert.equal(mergeCollected({anime},[{...result,originalUrl:'changed'}]).counts.shows,0);
});

test('disabled sources retain existing release links', async () => {
  const library = {anime:[{catalogId:1,source_urls:{},episodes:[{number:1,links:[{type:'github-video',url:'existing'}]}]}]};
  const copy = structuredClone(library);
  const videos = await prepareVideos(library,{assets:[], deadline:Date.now()+1000, failures:[],log:()=>{}});
  videos.apply(copy);
  assert.deepEqual(copy,library);
});

import {due,missing,retry,health} from '../plan.mjs';
import {collectShow} from '../sync-library.mjs';

test('completed series, upcoming releases and gaps obey schedule and targeted overrides',()=>{
  const show={catalogId:7,status:'completed',total_episodes:3,episodes:[1,3].map(number=>({number,links:[{}]}))};
  assert.deepEqual(missing(show),[2]);
  assert.equal(due(show,0),true);
  show.episodes.push({number:2,links:[{}]});
  assert.equal(due(show,0),false);
  show.status='airing';
  show.next_episode_at='2030-01-01T00:00:00Z';
  assert.equal(due(show,0),false);
  assert.equal(due(show,Date.parse(show.next_episode_at)),true);
  show.sync_enabled=false;
  assert.equal(due(show,0,'7'),true);
  assert.equal(due(show,0,'8'),false);
  assert.equal(due(show,0),false);
});
test('temporary errors back off, permanent errors stop, log is bounded', async()=>{
  const waits=[], row={};
  let count=0;
  await retry(async()=>{if(count++<2) throw Error('HTTP 503');},Date.now()+10000,n=>waits.push(n));
  assert.deepEqual(waits,[1000,2000]);
  await assert.rejects(retry(()=>{throw Error('HTTP 404');}, Infinity),/404/);
  for(let i=0;i<15;i++) health(row,'failed');
  health(row,null);
  assert.equal(row.sync_log.length,12);
  assert.equal(row.last_error,null);
});
test('source switch leaves URLs intact',()=>{
  const row={source_urls:{yalanime:base.href},provider_options:{yalanime:{enabled:false}}};
  assert.equal(configured(row,'yalanime'),null);
  assert.equal(row.source_urls.yalanime,base.href);
});
test('incremental collection skips saved links and can refresh a single episode', async()=>{
  const row={catalogId:7,source_urls:{yalanime:base.href},episodes:[1,2,3,4].map(number=>({number,links:[{}]}))};
  const calls=[];
  const fetchHtml=async url=>{
    calls.push(url);
    return {ok:true,url,text:async()=>url===base.href?markup(false):'<video src="https://example.org/demo.mp4"></video>'};
  };
  const options={source,deadline:Date.now()+30000,fetchHtml};
  await collectShow(row,options);
  assert.deepEqual(calls,[base.href]);
  const result=await collectShow(row,{...options,only:2});
  assert.deepEqual(result.episodes.map(e=>e.number),[2]);
  assert.equal(calls.length,3);
});

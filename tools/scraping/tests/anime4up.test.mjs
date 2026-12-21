import test from 'node:test';
import assert from 'node:assert/strict';
import { source, assetKey } from '../sources/providers.mjs';
import { discoverAnime4up, episodeIndex } from '../sources/anime4up.mjs';
import { prepareVideos } from '../mirror/video-mirror.mjs';
import { parseSources } from '../../admin/validation.mjs';

const url = 'https://anime4up.boats/?anime=d41247b017f0';
const show = (anime4up=url) => ({catalogId:77,source_urls:{anime4up},title:'A',episodes:[]});
const deadline = () => Date.now()+30000;
const quiet = () => {};

test('Anime4up keeps distinct series IDs, ignores episode numbers for filenames and rejects other pages', () => {
  assert.equal(assetKey(show()),assetKey(show(url+'&ep=12')));
  assert.notEqual(assetKey(show()),assetKey(show(url.replace('d412','b123'))));
  assert.equal(parseSources(null,{anime4up:url,yalanime:'',anime_slayer:''}).changes.anime4up,url);
  for (const bad of [null,'','https://anime4up.boats/',url+'&anime=abcdef123456',url+'&ep=x',
    url.replace('boats','boats.example.org'),url.replace('https','http')])
    assert.equal(source(show(bad),'anime4up'),null);
});

test('episode numbers come from labels, not reversed list indexes', () => {
  const index=episodeIndex(url+'&ep=12',['الحلقة12','الحلقة ١١','الحلقة1']);
  assert.deepEqual([...index.keys()],[12,11,1]);
  assert.equal(index.get(11),url+'&ep=11');
  assert.throws(()=>episodeIndex(url,['الحلقة2','الحلقة ٢']),/Ambiguous/);
  assert.throws(()=>episodeIndex(url,['trailer']),/No numbered/);
});

test('disabled or empty URLs do not request pages and verification does not add empty rows',async()=>{
  const rows=[show(null),{...show(),provider_options:{anime4up:{enabled:false}}},show()];
  let calls=0;
  const issues=[];
  await discoverAnime4up({anime:rows},deadline(),issues,async()=>{calls++;throw Error('Site verification required')});
  assert.equal(calls,1);
  assert.match(issues[0].error,/verification required/);
  assert.ok(rows.every(r=>!r.episodes.length));
});

test('Anime4up after Slayer failure links a verified upload once and skips it on subsequent runs',async()=>{
  const current={anime:[show()]};
  const staged=structuredClone(current);
  const failures=[],assets=[];
  const index=await discoverAnime4up(staged,deadline(),failures,async page=>episodeIndex(page,['الحلقة12']));
  let reads=0;
  const anime4up={index,read:async (href,end,n)=>{
    assert.equal(href,url+'&ep=12');assert.equal(n,12);reads++;
    return 'https://mega.nz/embed/abcdefgh#'+'A'.repeat(43);
  }};
  const options={anime4up,assets,failures,deadline:deadline(),log:quiet,
    fallback:{index:new Map([[77,new Map([[12,'fixture']])]]),download:async()=>{throw Error('offline')}},
    download:async()=>({path:'fixture',extension:'.mp4'}),
    inspect:async()=>({size:22,digest:'sha256:'+'a'.repeat(64)}),
    storage:{upload:async name=>({id:2,name,size:22,state:'uploaded',browser_download_url:'https://example.org/'+name})}};
  (await prepareVideos(staged,options)).apply(current);
  assert.deepEqual(failures,[]);
  assert.equal(current.anime[0].episodes[0].links[0].type,'github-video');
  assert.equal(current.anime[0].last_video_source,'anime4up');
  await prepareVideos(current,options);
  assert.equal(reads,1);
  assert.equal(assets.length,1);
});

import {latestFor} from '../sources/anime4up.mjs';
const original='https://anime4up.boats/?anime=c44e32da6055&ep=11';
const newest='https://anime4up.boats/?anime=99e73e37322a&ep=12';
const title='انمي Ao Ashi الموسم 2 الحلقة 11 مترجمة اون لاين';
const label='انمي Ao Ashi الموسم 2 الحلقة 12 والأخيرة مترجمة اون لاين';
test('uses the exact latest URL and verifies the episode page against the configured season',async()=>{
  const fixture=show(original);
  const issues=[];
  const index=await discoverAnime4up({anime:[fixture]},deadline(),issues,
    async href=>href===original ? {title,episodes:episodeIndex(href,['الحلقة11'])}
      : {title:label,episodes:episodeIndex(href,['الحلقة12'])},
    async()=>[{label,href:newest}]);
  assert.deepEqual(issues,[]);
  assert.equal(index.get(77).get(12),newest);
  assert.equal(index.get(77).get(11),original);
});
test('reject wrong season, number, host, and conflicting URLs',()=>{
  assert.equal(latestFor(title,[{label:label.replace('الموسم 2','الموسم 1'),href:newest},
    {label,href:newest.replace('ep=12','ep=13')},{label,href:newest.replace('boats','invalid')}]).size,0);
  assert.throws(()=>latestFor(title,[{label,href:newest},{label,href:original.replace('ep=11','ep=12')}]),/Ambiguous/);
});
test('a mismatched page never replaces the configured episode list',async()=>{
  const issues=[];
  const result=await discoverAnime4up({anime:[show(original)]},deadline(),issues,
    async href=>({title:href===original?title:'Different',episodes:episodeIndex(href,[href===original?'الحلقة11':'الحلقة12'])}),
    async()=>[{label,href:newest}]);
  assert.equal(result.get(77).has(12),false);
  assert.equal(result.get(77).has(11),true);
  assert.equal(issues.length,1);
});

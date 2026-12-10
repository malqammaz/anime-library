import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {callRpc} from '../supabase-client.js';
import {normalizeLibrary} from '../library-data.js';
import {episodeHref,animeHref} from '../frontend/src/routing.js';
const require=createRequire(new URL('../frontend/package.json',import.meta.url));
const {chromium}=require('playwright');
const base='https://malqammaz.github.io/anime-library/';
const origin=new URL(base).origin;
const results=[], blocked=[], errors=[];
let browser, context, mobile, catalog, prefs;
const reads=new Set(['read_relational_catalog','public_watch_history','public_watch_history_v3','public_library_preferences','public_episode_progress_summary','public_episode_progress']);
const permitted=(name,body)=>{
  if(!reads.has(name))return false;
  if(name==='public_episode_progress')return typeof body.episode==='string'&&body.seconds==null&&Object.keys(body).every(k=>['episode','seconds'].includes(k));
  return Object.values(body).every(v=>v==null);
};
async function check(name,fn){
  try{const details=await fn();results.push({name,pass:true,details});console.log('PASS',name,JSON.stringify(details??''));}
  catch(e){const error=String(e).slice(0,400);results.push({name,pass:false,error});console.log('FAIL',name,error);}
}
async function isolate(c){
  await c.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.hostname.endsWith('.supabase.co')){
      if(req.method()==='OPTIONS')return route.continue();
      let body={};try{body=req.postDataJSON()||{};}catch{}
      const name=url.pathname.split('/').at(-1);
      if(req.method()==='POST'&&url.pathname.startsWith('/rest/v1/rpc/')&&permitted(name,body))return route.continue();
      blocked.push(name);
      return route.fulfill({status:403,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{"message":"Read-only smoke test"}'});
    }
    if(!['GET','HEAD','OPTIONS'].includes(req.method()))return route.abort();
    // Do not retrieve video files or load external hosting pages during smoke checks.
    if(req.resourceType()==='media'||url.pathname.includes('/releases/download/episode-videos/'))return route.abort();
    if(req.isNavigationRequest()&&url.origin!==origin)return route.abort();
    return route.continue();
  });
}
function track(p){p.on('pageerror',e=>errors.push(String(e).slice(0,300)));return p;}
async function ready(p){await p.locator('.stream-poster').first().waitFor({timeout:25000});}
async function selectHome(p){await p.goto(base,{waitUntil:'domcontentloaded'});await ready(p);}
try{
  await check('Live HTML is reachable',async()=>{const r=await fetch(base);assert.equal(r.status,200);const html=await r.text();assert.match(html,/id=["']app["']/);return {status:r.status};});
  await check('Live catalog RPC and normalization',async()=>{const r=await callRpc('read_relational_catalog',{});catalog=normalizeLibrary(r.document);assert.ok(catalog.anime.length>0);return {anime:catalog.anime.length,episodes:catalog.anime.reduce((a,s)=>a+s.episodes.length,0)};});
  await check('Live stable and legacy watch history',async()=>{const a=await callRpc('public_watch_history',{}),b=await callRpc('public_watch_history_v3',{});assert.ok(Array.isArray(a)&&Array.isArray(b));assert.deepEqual(a,b);return {watchedKeys:b.length};});
  await check('Live playback summary',async()=>{const r=await callRpc('public_episode_progress_summary',{});assert.ok(r&&typeof r==='object'&&!Array.isArray(r));for(const v of Object.values(r))assert.ok(Number.isInteger(v.position_seconds)&&v.position_seconds>=0);return {savedPositions:Object.keys(r).length};});
  await check('Live shared preferences RPC',async()=>{prefs=await callRpc('public_library_preferences',{});assert.ok(prefs&&Array.isArray(prefs.favorites)&&Array.isArray(prefs.dismissed));assert.ok(typeof prefs.autoAdvance==='boolean'&&Number.isInteger(prefs.countdown));return {favorites:prefs.favorites.length,dismissed:prefs.dismissed.length,countdown:prefs.countdown};});
  browser=await chromium.launch({headless:true});
  context=await browser.newContext({serviceWorkers:'block',viewport:{width:1366,height:900}});
  await isolate(context);
  const page=track(await context.newPage());
  await check('Deployed homepage renders real catalog',async()=>{await selectHome(page);if(catalog)assert.equal(await page.locator('.stream-poster').count(),catalog.anime.length);return {posters:await page.locator('.stream-poster').count()};});
  await check('Search and empty state',async()=>{await ready(page);const q=page.locator('input[type=search]').first();await q.fill('not-a-real-anime-987654321');await page.locator('.empty-state').waitFor();assert.equal(await page.locator('.stream-poster').count(),0);await q.fill('');await ready(page);});
  await check('Favorites filter and shared settings render without login',async()=>{await page.getByRole('button',{name:'قائمتي',exact:true}).click();if(prefs){const expected=catalog?.anime.filter(s=>prefs.favorites.includes(s.catalogId?'id:'+s.catalogId:'title:'+s.title)).length;if(expected!==undefined)await page.waitForFunction(n=>document.querySelectorAll('.stream-poster').length===n,expected);}await page.getByRole('link',{name:'الإعدادات'}).click();await page.locator('.settings').waitFor();assert.equal(await page.locator('input[type=password]').count(),0);if(prefs)await page.waitForFunction(n=>document.querySelector('.settings select')?.value===String(n),prefs.countdown);});
  const idx=catalog?.anime.findIndex(s=>s.episodes.length>0)??-1;
  const show=idx>=0?catalog.anime[idx]:null;
  await check('Series route, title and list/grid controls are present',async()=>{assert.ok(show,'No anime with episodes');await page.goto(new URL(animeHref(show,idx).replace(/^\//,''),base).href);await page.locator('.series-header h1').waitFor();assert.equal(await page.locator('.series-header h1').innerText(),show.title);await page.locator('.stream-episode').first().waitFor();assert.ok(await page.getByRole('button',{name:'عرض شبكة'}).isVisible());assert.ok(await page.getByRole('button',{name:'عرض قائمة'}).isVisible());return {rendered:await page.locator('.stream-episode').count()};});
  await check('Real episode route and sources',async()=>{assert.ok(show);await page.locator('.stream-entry').first().click();await page.locator('.episode-nav').waitFor();await page.getByRole('heading',{name:'مصادر المشاهدة'}).waitFor();return {sourceCards:await page.locator('.source-card').count(),internalPlayer:await page.locator('iframe.inline-player').count()};});
  await check('Internal player loads deployed controls',async()=>{assert.ok(catalog);let found;for(let i=0;i<catalog.anime.length&&!found;i++){const s=catalog.anime[i];const j=s.episodes.findIndex(e=>e.links.some(l=>/github\.com\/malqammaz\/anime-library\/releases\/download\/episode-videos\/episode-[a-f0-9]{64}\./.test(l.url)));if(j>=0)found={s,i,j};}if(!found)return {skipped:'No mirrored video in catalog'};const {s,i,j}=found;await page.goto(new URL(episodeHref(s,i,s.episodes[j],j).replace(/^\//,''),base).href);const frame=page.frameLocator('iframe.inline-player');await frame.locator('video').waitFor({timeout:20000});for(const id of ['seek','play','speed','mute','volume','restart','next','episodes','full'])assert.equal(await frame.locator('#'+id).count(),1);return {media:'blocked intentionally; controls checked only'};});
  mobile=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await isolate(mobile);
  const mp=track(await mobile.newPage());
  await check('Fresh mobile browser reads real catalog without horizontal overflow',async()=>{await selectHome(mp);assert.ok(await mp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));});
  await check('No uncaught browser errors',async()=>{assert.deepEqual(errors,[]);});
}finally{
  await mobile?.close();await context?.close();await browser?.close();
  await mkdir('live-smoke',{recursive:true});
  await writeFile('live-smoke/results.json',JSON.stringify({results,blockedWriteAttempts:blocked.length,errors},null,2));
  console.log('SUMMARY',JSON.stringify({passed:results.filter(r=>r.pass).length,failed:results.filter(r=>!r.pass).length,blockedWriteAttempts:blocked.length}));
  if(results.some(r=>!r.pass))process.exitCode=1;
}

import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const require = createRequire(new URL('../frontend/package.json', import.meta.url));
const { chromium } = require('playwright');
const origin = 'http://127.0.0.1:4173';
const base = origin + '/anime-library/';
const out = new URL('../browser-preview/', import.meta.url);
await mkdir(out,{recursive:true});
const clip = await readFile(new URL('fixture.mp4',out));
const results = [];
const asset = n => 'episode-' + n.toString(16).padStart(64,'0') + '.mp4';
const mirror = n => ({url:'https://github.com/malqammaz/anime-library/releases/download/episode-videos/'+asset(n),label:'Internal video',quality:'720p',type:'video'});
const source = {url:'https://example.test/sample',label:'Sample source',quality:'1080p',type:'host-link'};
const names = ['Black Clover Season 2','Crimson Horizon','Moonlit Journey','Starfall Academy','Azure Kingdom','Silent Forest'];
const colors = [['#83334a','#1b2443'],['#c56a42','#332141'],['#39829b','#2c2550'],['#8263ab','#172d43'],['#30686b','#182f47'],['#627c45','#292641']];
const anime=names.map((title,i)=>({catalogId:String(i+2),title,image:origin+'/mock-poster/'+i+'.svg',episodes:Array.from({length:i===0?5:3},(_,j)=>({number:j+1,title:'الحلقة '+(j+1),addedOrder:i*10+j+1,links:i===0&&j<3?[mirror(j+1),source]:[source]}))}));
const document={anime};
let revision=1,catalogReads=0,revisionReads=0,revisionSupported=true;
const records={'["2","2"]':{position_seconds:18,duration_seconds:120,updated_at:'2026-12-10T00:00:00Z'}};
let sharedPreferences={autoAdvance:true,countdown:10,volume:1,muted:false,speed:1,layout:'list',favorites:[],dismissed:[],segments:{}};
const watched=new Set(['["black clover season 2","1"]']);
const cors={'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'*'};
function poster(i) {
 const [a,b]=colors[i]||colors[0];
 return '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="540" viewBox="0 0 360 540"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="'+a+'"/><stop offset="1" stop-color="'+b+'"/></linearGradient></defs><rect width="360" height="540" fill="url(#g)"/><circle cx="180" cy="185" r="100" fill="#ffffff18" stroke="#ffffff40" stroke-width="2"/><path d="M0 390 100 245 180 340 255 180 360 355V540H0Z" fill="#080a15a0"/><path d="M160 165h40l35 120-55 48-55-48z" fill="#ffffff30"/><text x="180" y="440" font-size="20" font-family="sans-serif" fill="white" text-anchor="middle">SAMPLE ARTWORK</text><text x="180" y="475" font-size="14" font-family="sans-serif" fill="#ffffffbb" text-anchor="middle">'+(i+1)+'</text></svg>';
}
async function intercept(context) {
 await context.route('**/mock-poster/*.svg',r=>r.fulfill({contentType:'image/svg+xml',body:poster(Number(r.request().url().match(/(\d+)\.svg$/)[1]))}));
 await context.route('https://kkeccyhbpwevqfxpvuek.supabase.co/**',async route=>{
   const req=route.request();
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   const body=req.postDataJSON()||{};
   const name=req.url().split('/').at(-1);
   let value;
   if(name==='read_relational_catalog'){catalogReads++;value={revision,document};}
   else if(name==='read_catalog_revision'){revisionReads++;if(!revisionSupported)return route.fulfill({status:404,headers:cors,body:'{}'});value=revision;}
   else if(name==='public_library_preferences'){
     const change=body.change;
     if(change){
       const {field,key,value}=change;
       if(field==='favorites'||field==='dismissed'){
         sharedPreferences[field]=value?[...new Set([...sharedPreferences[field],key])]:sharedPreferences[field].filter(v=>v!==key);
       }else if(field==='segments'){
         if(value===null)delete sharedPreferences.segments[key];else sharedPreferences.segments[key]=value;
       }else sharedPreferences[field]=value;
     }
     value=sharedPreferences;
   }
   else if(name==='public_watch_history'||name==='public_watch_history_v3'){
     if(body.episode){if(body.watched)watched.add(body.episode);else watched.delete(body.episode);value=body.watched;}
     else value=[...watched];
   } else if(name==='public_episode_progress_summary')value=records;
   else if(name==='public_episode_progress'||name==='save_episode_progress_details'){
     if(body.seconds!==undefined){records[body.episode]={position_seconds:body.seconds,duration_seconds:body.duration||records[body.episode]?.duration_seconds||120,updated_at:new Date().toISOString()};value=body.seconds;}
     else value=records[body.episode]?.position_seconds||0;
   }else return route.fulfill({status:404,headers:cors,body:'{}'});
   return route.fulfill({status:200,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(value)});
 });
 await context.route('https://github.com/malqammaz/anime-library/releases/download/episode-videos/**',async route=>{
   const range=route.request().headers().range;
   const match=range?.match(/^bytes=(\d+)-(\d*)$/);
   const headers={'accept-ranges':'bytes','access-control-allow-origin':'*','content-type':'video/mp4'};
   if(match){
     const start=Number(match[1]),end=Math.min(match[2]?Number(match[2]):clip.length-1,clip.length-1);
     if(start>=clip.length)return route.fulfill({status:416,headers:{...headers,'content-range':'bytes */'+clip.length}});
     return route.fulfill({status:206,headers:{...headers,'content-range':'bytes '+start+'-'+end+'/'+clip.length,'content-length':String(end-start+1)},body:clip.subarray(start,end+1)});
   }
   return route.fulfill({status:200,headers:{...headers,'content-length':String(clip.length)},body:clip});
 });
}
async function until(predicate){const end=Date.now()+10000;while(!predicate()){if(Date.now()>end)throw Error('Shared preference write did not arrive');await new Promise(r=>setTimeout(r,100));}}
async function shot(page,name){await page.screenshot({path:new URL(name+'.png',out).pathname,fullPage:true});}
async function check(name,fn){try{await fn();results.push({name,pass:true});console.log('PASS',name);}catch(e){results.push({name,pass:false,error:String(e)});console.error('FAIL',name,e);throw e;}}
for(let i=0;i<40;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
const browser=await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required']});
let context,mobile;
try {
 context=await browser.newContext({serviceWorkers:'block',viewport:{width:1366,height:900},recordVideo:{dir:out.pathname,size:{width:1366,height:900}}});
 await intercept(context);
 const page=await context.newPage();
 page.on('pageerror',err=>{console.error('PAGE ERROR',err);results.push({name:'browser runtime error',pass:false,error:String(err)});});
 await page.goto(base);
 await page.locator('.stream-poster').first().waitFor();
 await page.waitForTimeout(1000);
 await check('Desktop catalog uses five poster columns',async()=>{assert.equal(await page.locator('.stream-posters').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(/\s+/).length),5);});
 await check('Homepage shows six posters and a real-progress shelf',async()=>{assert.equal(await page.locator('.stream-poster').count(),6);await page.getByRole('heading',{name:'متابعة المشاهدة'}).waitFor();assert.match(await page.locator('.stream-tile').first().innerText(),/متبقٍ/);});
 await check('Favorites and dismissible shelf',async()=>{await page.locator('.favorite-button').first().click();await page.getByRole('button',{name:'قائمتي',exact:true}).click();assert.equal(await page.locator('.stream-poster').count(),1);await page.getByRole('button',{name:'الكل',exact:true}).click();await page.locator('.dismiss-button').first().click();assert.equal(await page.getByRole('heading',{name:'متابعة المشاهدة'}).count(),0);await page.getByRole('link',{name:'الإعدادات'}).click();await page.getByRole('button',{name:'إظهار الكل'}).click();await page.getByRole('link',{name:'المكتبة',exact:true}).first().click();await page.locator('.stream-poster').first().waitFor();});
 await check('Favorites and settings synchronize to a fresh device without login',async()=>{
   await until(()=>sharedPreferences.favorites.includes('id:2')&&sharedPreferences.dismissed.length===0);
   await page.getByRole('link',{name:'الإعدادات'}).click();
   await page.locator('.settings select').first().selectOption('15');
   await until(()=>sharedPreferences.countdown===15);
   const other=await browser.newContext({serviceWorkers:'block',viewport:{width:1000,height:800}});
   try{
     await intercept(other);
     const op=await other.newPage();
     await op.goto(base);
     await op.locator('.favorite-button[aria-pressed=true]').first().waitFor();
     await op.getByRole('button',{name:'قائمتي',exact:true}).click();
     assert.equal(await op.locator('.stream-poster').count(),1);
     await op.getByRole('link',{name:'الإعدادات'}).click();
     await op.waitForFunction(()=>document.querySelector('.settings select')?.value==='15');
     assert.equal(await op.locator('input[type=password]').count(),0);
     await op.locator('.settings select').first().selectOption('10');
     await until(()=>sharedPreferences.countdown===10);
   }finally{await other.close();}
   await page.reload();
   await page.locator('.settings select').first().waitFor();
   await page.waitForFunction(()=>document.querySelector('.settings select')?.value==='10');
   await page.getByRole('link',{name:'المكتبة',exact:true}).first().click();
   await page.locator('.stream-poster').first().waitFor();
 });
 await check('Unchanged catalog revision avoids downloading the full catalog',async()=>{const reads=catalogReads,checks=revisionReads;await page.reload();await page.locator('.stream-poster').first().waitFor();await until(()=>revisionReads>checks);assert.equal(catalogReads,reads);});
 await check('Changed revision refreshes the cached catalog and older API still works',async()=>{
   const reads=catalogReads;revision++;document.anime[1].title='Crimson Horizon Updated';
   await page.reload();await page.getByText('Crimson Horizon Updated',{exact:true}).first().waitFor();assert.ok(catalogReads>reads);
   const before=catalogReads;revisionSupported=false;document.anime[1].title='Crimson Horizon';revision++;
   await page.reload();await page.getByText('Crimson Horizon',{exact:true}).first().waitFor();assert.ok(catalogReads>before);revisionSupported=true;
 });
 await check('Compact resume and grouped recent releases',async()=>{assert.equal(await page.locator('.resume.single').count(),1);assert.ok(await page.locator('.recent-count').count()>0);assert.ok(await page.locator('.recent-series').count()>0);});
 await shot(page,'01-home-desktop');await page.waitForTimeout(1600);
 await check('Search and watching filter',async()=>{const q=page.locator('input[type=search]').first();await q.fill('Crimson');assert.equal(await page.locator('.stream-poster').count(),1);await q.fill('');await page.getByRole('button',{name:'أشاهد الآن'}).click();assert.equal(await page.locator('.stream-poster').count(),1);await page.getByRole('button',{name:'الكل',exact:true}).click();});
 await page.locator('.stream-poster').first().click();
 await page.locator('.series-header h1').waitFor();
 await check('Series title, list, grid and saved position',async()=>{assert.equal(await page.locator('.series-header h1').innerText(),'Black Clover Season 2');assert.equal(await page.locator('.stream-episode').count(),5);await page.getByRole('button',{name:'عرض شبكة'}).click();assert.equal(await page.locator('.episode-list.grid .stream-episode').count(),5);});
 await shot(page,'02-series-grid');await page.waitForTimeout(1200);
 await page.getByRole('button',{name:'عرض قائمة'}).click();
 await check('Episode play control is 44px and entire link remains clickable',async()=>{const play=page.locator('.episode-play').first();assert.ok(await play.evaluate(el=>{const r=el.getBoundingClientRect();return r.width===44&&r.height===44&&getComputedStyle(el).backgroundColor==='rgb(217, 37, 59)';}));assert.equal(await play.locator('..').getAttribute('href'),await page.locator('.stream-entry').first().getAttribute('href'));});
 await shot(page,'03-series-list');await page.waitForTimeout(1000);
 await page.locator('.series-header .ui-button.primary').click();
 await page.locator('iframe.inline-player').waitFor();
 let frame=page.frameLocator('iframe.inline-player');
 await frame.locator('video').waitFor();
 await check('Player resumes from shared sample progress and loads alternatives',async()=>{await frame.locator('video').evaluate(v=>new Promise((resolve,reject)=>{const end=Date.now()+12000;const timer=setInterval(()=>{if(v.readyState>=2&&v.currentTime>=18){clearInterval(timer);resolve();}else if(Date.now()>end){clearInterval(timer);reject(Error('Video failed to resume'));}},100);}));await page.locator('.source-card.internal').waitFor();assert.equal(await page.locator('a.source-card').count(),1);});
 await page.mouse.move(500,350);await shot(page,'04-player-desktop');await page.waitForTimeout(1000);
 await check('Player speed, mute and seek controls',async()=>{await frame.locator('#player-settings').click();await frame.locator('#speed').click();assert.equal(await frame.locator('video').evaluate(v=>v.playbackRate),1.25);await frame.locator('#restart').click();assert.ok(await frame.locator('video').evaluate(v=>v.currentTime)<2);await frame.locator('#close-player-settings').click();await frame.locator('#mute').click();assert.equal(await frame.locator('video').evaluate(v=>v.muted),true);});
 await check('Settings panel keyboard focus and escape',async()=>{await frame.locator('#player-settings').click();await frame.locator('#player-settings-panel').waitFor({state:'visible'});await frame.locator('#close-player-settings').press('Escape');await frame.locator('#player-settings-panel').waitFor({state:'hidden'});assert.equal(await frame.locator('#player-settings').evaluate(el=>el===el.ownerDocument.activeElement),true);});
 await check('Episode picker and timeline timestamp',async()=>{await frame.locator('#episodes').click();assert.equal(await frame.locator('.episode-option').count(),5);await frame.locator('#close-episodes').click();await frame.locator('#seek').hover();await frame.locator('#timeline-preview').waitFor({state:'visible'});for(const x of [1, (await frame.locator('#seek').boundingBox()).width-1]){await frame.locator('#seek').hover({position:{x,y:10}});assert.ok(await frame.locator('#timeline-preview').evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1;}));}});
 await check('Countdown shows and mouse cancels it',async()=>{
   await frame.locator('video').evaluate(v=>{v.currentTime=45;v.play();});
   await frame.locator('#next-countdown').waitFor({state:'visible'});
   await shot(page,'05-countdown');await page.waitForTimeout(1000);
   await page.mouse.move(600,380,{steps:4});await frame.locator('#next-countdown').waitFor({state:'hidden'});
   assert.equal(await frame.locator('#next').isVisible(),true);
 });
 await check('External-source-only episode page',async()=>{await page.goto(base+'anime-id/2/episode/4');await page.locator('a.source-card').waitFor();assert.equal(await page.locator('iframe.inline-player').count(),0);});
 await shot(page,'06-sources');await page.waitForTimeout(1200);
 mobile=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 await intercept(mobile);
 const mp=await mobile.newPage();
 await mp.goto(base);await mp.locator('.stream-poster').first().waitFor();await mp.waitForTimeout(1000);
 await check('Mobile catalog retains two poster columns',async()=>{assert.equal(await mp.locator('.stream-posters').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(/\s+/).length),2);});
 await check('Mobile layout has no horizontal page overflow',async()=>{assert.ok(await mp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));});
 await shot(mp,'07-mobile-home');
 await check('Mobile filter bar remains on one line and touch targets are large',async()=>{assert.equal(await mp.locator('.filters').evaluate(el=>new Set([...el.children].map(c=>Math.round(c.getBoundingClientRect().top))).size),1);assert.ok(await mp.locator('.favorite-button').first().evaluate(el=>el.offsetWidth>=44&&el.offsetHeight>=44));});
 await mp.locator('.stream-poster').first().click();await mp.locator('.series-header h1').waitFor();
 await check('Mobile episode rows have compact labeled toggles and no duplicate numbers',async()=>{assert.equal(await mp.locator('.episode-number').count(),0);assert.equal(await mp.locator('.watch-label').first().isVisible(),false);assert.ok(await mp.locator('.watch-toggle').first().evaluate(el=>el.offsetWidth>=44&&el.offsetHeight>=44&&Boolean(el.getAttribute('aria-label'))));});
 await check('Mobile episode play and watch controls fit the row',async()=>{assert.ok(await mp.locator('.episode-play').first().evaluate(el=>el.offsetWidth===44&&el.offsetHeight===44));assert.ok(await mp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));});
 await shot(mp,'08-mobile-series');
 await mp.locator('.series-header .ui-button.primary').click();
 const mf=mp.frameLocator('iframe.inline-player');
 await mf.locator('#play').waitFor();
 await check('Mobile player controls and settings fit within the player',async()=>{await mf.locator('video').evaluate(v=>new Promise((resolve,reject)=>{const end=Date.now()+12000;const timer=setInterval(()=>{if(v.readyState>=2){clearInterval(timer);v.pause();resolve();}else if(Date.now()>end){clearInterval(timer);reject(Error('Mobile video not ready'));}},100);}));await mf.locator('#player-settings').click();assert.ok(await mf.locator('#player-settings-panel').evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1;}));await shot(mp,'09-mobile-player-settings');await mf.locator('#close-player-settings').click();assert.ok(await mf.locator('.actions').evaluate(el=>[...el.querySelectorAll('button:not([hidden])')].every(b=>{const r=b.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1;})));});
 await shot(mp,'10-mobile-player');
 await mp.getByRole('link',{name:'الإعدادات'}).click();await mp.locator('.settings').waitFor();await shot(mp,'11-mobile-settings');
}finally{
 if(mobile)await mobile.close();
 if(context)await context.close();
 await browser.close();
 await writeFile(new URL('results.json',out),JSON.stringify({fixture:true,results},null,2));
 if(results.some(r=>!r.pass))process.exitCode=1;
}

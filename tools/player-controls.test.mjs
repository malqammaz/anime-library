import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAutoAdvance} from '../frontend/src/player/autoAdvance.js';
import {formatTime} from '../frontend/src/player/progressSummary.js';

const source=readFileSync(new URL('../frontend/src/player/mountVideoPlayer.js',import.meta.url),'utf8')
  .replace(/^import\s[\s\S]*?;\s*\n/gm,'').replace('export function mountVideoPlayer()','function mountVideoPlayer()');
const mount=new Function('document','window','location','performance','setInterval','clearInterval','setTimeout','clearTimeout','createEpisodeProgress','cacheProgress','readCachedProgress','formatTime','createAutoAdvance','readPreferences','updatePreferences','syncPreferences','subscribePreferences','speeds','mountPlayerExtras',source+'\nmountVideoPlayer();');

async function fixture(hasNext=true) {
  let now=0,id=0;
  const timers=new Map(),messages=[],saves=[];
  function element(tagName='BUTTON'){
    let listeners={};
    return {tagName,hidden:false,disabled:false,textContent:'',style:{setProperty(){}},
      classList:{items:new Set(),contains(v){return this.items.has(v)},add(v){this.items.add(v)},remove(v){this.items.delete(v)}},
      addEventListener(t,f,opt){(listeners[t]??=[]).push({f,once:opt?.once})},
      emit(t,e={}){for(const l of [...(listeners[t]||[])]){l.f(e);if(l.once)listeners[t]=listeners[t].filter(x=>x!==l)}},
      setAttribute(){},focus(){},contains(){return false},click(){if(!this.disabled)this.onclick?.()}};
  }
  const els=Object.fromEntries(['stage','seek','time','play','full','next','next-countdown','status','player-title','buffering','backward','forward','restart','mute','volume','speed'].map(key=>[key,element()]));
  els.next.hidden=true;els['next-countdown'].hidden=true;
  const controls=element(),video=Object.assign(element('VIDEO'),{duration:1200,currentTime:0,paused:true,seeking:false,ended:false,error:null,readyState:4,volume:1,muted:false,playbackRate:1,
    play(){this.paused=false;this.ended=false;this.emit('play');this.emit('playing');return Promise.resolve()},
    pause(){this.paused=true;this.emit('pause')}});
  const doc=Object.assign(element('DOCUMENT'),{getElementById(k){return els[k]},querySelector(s){return s==='video'?video:controls},fullscreenEnabled:true,activeElement:null});
  const parent={postMessage(x){messages.push(x.type)}},win=Object.assign(element(),{parent});
  const location={search:'?next='+(hasNext?'1':'0')+'&asset=episode-'+'a'.repeat(64)+'.mp4&progress=test&title=Episode',origin:'https://example.test'};
  function schedule(f,ms,repeat){const k=++id;timers.set(k,{f,ms,repeat,at:now+ms});return k}
  function clear(k){timers.delete(k)}
  function tick(ms){const end=now+ms;for(;;){const item=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];if(!item||item[1].at>end)break;const [k,t]=item;now=t.at;if(t.repeat)t.at+=t.ms;else timers.delete(k);t.f()}now=end}
  mount(doc,win,location,{now:()=>now},(f,ms)=>schedule(f,ms,true),clear,(f,ms)=>schedule(f,ms,false),clear,()=>({open:async()=>0,save:(...args)=>saves.push(args)}),()=>{},()=>({}),formatTime,createAutoAdvance,()=>({autoAdvance:true,countdown:10,volume:1,muted:false,speed:1}),()=>{},()=>Promise.resolve(true),()=>()=>{},[.75,1,1.25,1.5,2],()=>({configure(){}}));
  await Promise.resolve();video.emit('loadedmetadata');
  return {win,els,video,tick,saves,enter(t=1110){video.currentTime=t;video.emit('timeupdate')},move(){els.stage.emit('pointermove')},
    count(){return els['next-countdown'].textContent},visible(){return !els['next-countdown'].hidden},
    requests(){return messages.filter(x=>x==='next-episode-request').length},
    end(){video.currentTime=1200;video.ended=true;video.pause();video.emit('ended')},
    next(){win.emit('message',{origin:location.origin,source:parent,data:{type:'play-next-episode',asset:'episode-'+'b'.repeat(64)+'.mp4',next:true,progress:'next',title:'Next'}})}};
}
test('countdown still runs for ten seconds, even after video ends',async()=>{
  const a=await fixture();a.move();a.enter(1197);assert.equal(a.count(),'10');a.tick(3000);a.end();
  assert.equal(a.count(),'7');assert.equal(a.visible(),true);a.tick(6999);assert.equal(a.requests(),0);a.tick(1);assert.equal(a.requests(),1);
});
test('mouse cancels the visible timer but leaves next button functional',async()=>{
  const a=await fixture();a.enter();a.move();a.tick(12000);assert.equal(a.visible(),false);assert.equal(a.els.next.hidden,false);assert.equal(a.requests(),0);a.els.next.click();assert.equal(a.requests(),1);
});
test('no next episode does not start countdown',async()=>{
  const a=await fixture(false);a.enter();a.tick(12000);assert.equal(a.els.next.hidden,true);assert.equal(a.requests(),0);
});
test('pause is distinct from playback ending',async()=>{
  const a=await fixture();a.enter();a.video.pause();a.tick(12000);assert.equal(a.requests(),0);a.video.play();assert.equal(a.count(),'10');
});
test('new controls seek, restart, mute, set volume and cycle speed',async()=>{
  const a=await fixture();a.enter(100);a.els.forward.click();assert.equal(a.video.currentTime,110);a.els.backward.click();assert.equal(a.video.currentTime,100);a.els.restart.click();assert.equal(a.video.currentTime,0);
  a.els.mute.click();assert.equal(a.video.muted,true);a.els.volume.oninput({target:{value:'.5'}});assert.equal(a.video.volume,.5);assert.equal(a.video.muted,false);
  a.els.speed.click();assert.equal(a.video.playbackRate,1.25);
});
test('loading and title feedback work and duration is sent on save',async()=>{
  const a=await fixture();assert.equal(a.els['player-title'].textContent,'Episode');a.video.emit('waiting');assert.equal(a.els.buffering.hidden,false);a.video.emit('playing');assert.equal(a.els.buffering.hidden,true);
  a.enter(100);a.video.emit('seeked');assert.deepEqual(a.saves.at(-1),[100,1200]);
});
test('next video transition does not reuse the finished episode timer',async()=>{
  const a=await fixture();a.enter(1197);a.tick(3000);a.end();a.tick(7000);a.next();a.tick(15000);assert.equal(a.requests(),1);assert.equal(a.visible(),false);assert.equal(a.els.next.hidden,true);
});


test('Back and Forward switch the ready player without replacing the frame', async () => {
  const code=readFileSync(new URL('../frontend/src/composables/useEpisodePlayer.js',import.meta.url),'utf8')
    .replace(/^import .*;$/gm,'').replace('export function','function').replaceAll('import.meta.env.BASE_URL','"/"');
  let change;
  const origin='https://example.test';
  const player=new Function('ref','watch','useRouter','progressKey','episodeKey','location',
    code+'\nreturn useEpisodePlayer;')(value=>({value}),(item,callback)=>{change=callback;callback(item.value)},
      ()=>({}),(_,item)=>String(item.number),()=>{},{origin});
  const episodes=['a','b'].map((c,i)=>({title:c,number:i+1,links:[{
    url:'https://github.com/malqammaz/anime-library/releases/download/episode-videos/episode-'+c.repeat(64)+'.mp4'
  }]}));
  const route={value:{ei:0}},episode={value:episodes[0]},anime={value:{title:'A',episodes}};
  const {frame,playerUrl,playerMessage}=player({anime,episode,route});
  const src=playerUrl.value;
  const sent=[];
  const target={postMessage(message){sent.push(message)}};
  frame.value={contentWindow:target};
  await playerMessage({origin,source:target,data:{type:'player-ready'}});
  for (const index of [1,0,1]) {
    route.value.ei=index;
    episode.value=episodes[index];
    change(episode.value);
    assert.equal(playerUrl.value,src);
    assert.equal(sent.at(-1).progress,String(index+1));
    assert.equal(sent.at(-1).next,index===0);
  }
  assert.equal(sent.length,4);
});

test('manual pause survives reconnect and a later video retry', async () => {
  const {win,video,els,tick}=await fixture();
  win.emit('offline');
  els.play.click();
  assert.equal(video.paused,true);
  win.emit('online');
  assert.equal(video.paused,true);
  video.error={code:2};
  video.emit('error');
  tick(1000);
  video.error=null;
  video.emit('loadedmetadata');
  assert.equal(video.paused,true);
  els.play.click();
  assert.equal(video.paused,false);
});

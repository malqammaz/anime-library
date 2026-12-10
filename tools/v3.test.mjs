import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePreferences,showKey,toggleValue,preferenceChanges,applyPreferenceChanges} from '../frontend/src/utils/preferences.js';
import {pageSlice,pageCount,newestOrder} from '../frontend/src/utils/episodeRange.ts';
import {watchIdentity,isEpisodeWatched} from '../watch-history.js';
import {applyWatchChanges,enqueueWatch} from '../frontend/src/utils/watchQueue.js';
import {mergeProgress} from '../frontend/src/player/progressOutbox.js';
import {createAutoAdvance} from '../frontend/src/player/autoAdvance.js';
test('settings validate defaults, speed and range',()=>{const p=normalizePreferences({countdown:999,volume:-1,speed:5,layout:'unknown'});assert.equal(p.countdown,30);assert.equal(p.volume,0);assert.equal(p.speed,1);assert.equal(p.layout,'list');assert.deepEqual(toggleValue(['a'],'a'),[]);assert.equal(showKey({catalogId:'2'}),'id:2');});
test('pagination avoids oversized rendering and clamps invalid indexes',()=>{const items=Array.from({length:101},(_,i)=>i);assert.equal(pageCount(101),3);assert.deepEqual(pageSlice(items,2),[100]);assert.deepEqual(pageSlice(items,999),[100]);assert.equal(newestOrder([{addedOrder:4},{}]),4);});
test('stable watched identity survives rename and legacy reads remain compatible',()=>{const a={catalogId:'2',title:'Before'},e={number:1};const id=watchIdentity(a,e);assert.ok(isEpisodeWatched(new Set([id.key]),{...a,title:'After'},e));assert.ok(isEpisodeWatched(new Set([id.legacy]),a,e));const q=enqueueWatch(enqueueWatch([],id,true),id,false);assert.equal(q.length,1);assert.deepEqual([...applyWatchChanges([id.legacy,id.key],q)],[]);});
test('pending local rewind is preserved instead of taking maximum progress',()=>{assert.equal(mergeProgress({a:{position_seconds:100,updated_at:'2026-12-10'}},{a:{position_seconds:20,updated_at:'2026-12-09'}}).a.position_seconds,20);});
test('autoplay off and custom timer duration',()=>{let enabled=false,now=0,callback,count=0;const el={hidden:true};const timer=createAutoAdvance({eligible:()=>true,visible:()=>true,countdown:el,advance:()=>count++,seconds:()=>5,enabled:()=>enabled,now:()=>now,schedule:f=>{callback=f;return 1},cancelTimer:()=>{}});timer.update();assert.equal(el.hidden,true);enabled=true;timer.update();assert.equal(el.textContent,'5');now=5000;callback();assert.equal(count,1);});

test('shared preference operations preserve other device updates and allow removals',()=>{const prior=normalizePreferences({favorites:['id:1'],countdown:10});const changes=preferenceChanges(prior,{favorites:['id:2'],countdown:15});const remote=normalizePreferences({favorites:['id:1','id:3'],volume:.4});const merged=applyPreferenceChanges(remote,changes.map(change=>({change})));assert.deepEqual(merged.favorites,['id:3','id:2']);assert.equal(merged.countdown,15);assert.equal(merged.volume,.4);});

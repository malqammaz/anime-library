import assert from 'node:assert/strict';
import test from 'node:test';
import {deliver,notification} from '../../episode-push.mjs';
const events=[{id:32,title:'Series',anime_id:5,episode:'13'}];
const device={id:'device',endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{},events};
test('one notification per device and only acknowledge successful delivery', async()=>{
 const calls=[];
 const counts=await deliver({devices:[device]},async (_,body)=>assert.equal(JSON.parse(body).episode,'13'),(...args)=>calls.push(args));
 assert.equal(counts.sent,1);
 assert.deepEqual(calls,[['ack',{id:'device',cursor:32}]]);
 assert.equal(notification([...events,...events]).multiple,true);
});
test('remove expired devices but retry temporary failures',async()=>{
 for(const statusCode of [410,429]){
  const calls=[];
  await deliver({devices:[device]},async()=>{throw {statusCode}},op=>calls.push(op));
  assert.deepEqual(calls,statusCode===410?['expired']:[]);
 }
});
test('untrusted provider cannot receive a push',async()=>{
 let contacted=false;
 const result=await deliver({devices:[{...device,endpoint:'https://fcm.googleapis.com.example.org/test'}]},async()=>{contacted=true});
 assert.equal(result.failed,1);
 assert.equal(contacted,false);
});

test('PWA shows a notification and only opens a same-scope episode URL', async()=>{
  const {readFile}=await import('node:fs/promises');
  const {runInNewContext}=await import('node:vm');
  const handlers={},shown=[],opened=[];
  const scope='https://example.org/anime-library/';
  const self={
    registration:{scope,showNotification:(title,options)=>shown.push({title,...options})},
    clients:{matchAll:async()=>[],openWindow:url=>opened.push(url)},
    addEventListener:(type,handler)=>{handlers[type]=handler},
  };
  runInNewContext(await readFile('frontend/public/sw.js','utf8'),{self,URL});
  let pending;
  const waitUntil=task=>{pending=task};
  handlers.push({waitUntil,data:{json:()=>notification(events)}});
  await pending;
  assert.equal(shown.length,1);
  assert.match(shown[0].body,/13/);
  for(const data of [shown[0].data,{path:'https://external.invalid/'}]){
    handlers.notificationclick({notification:{data,close(){}},waitUntil});
    await pending;
  }
  assert.deepEqual(opened,[scope+'app/anime-id/5/episode/13',scope+'app/']);
});

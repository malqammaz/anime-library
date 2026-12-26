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

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {parseHTML} from 'linkedom';

test('admin recovery, owner login, queue, deletion confirmation and logout use scoped requests', async () => {
  const {window,document}=parseHTML(readFileSync('frontend/admin.html','utf8'));
  const $=selector=>document.querySelector(selector);
  const store=new Map(), requests=[];
  Object.assign(globalThis,{window,document,location:new URL('https://example.org/admin.html'),
    Option:class {constructor(label,value){const el=document.createElement('option');el.value=value;el.textContent=label;return el;}},
    fetch:async (url,init)=>{
      requests.push({url,body:JSON.parse(init.body||'{}'),auth:init.headers.Authorization});
      if(url.includes('/token?')) return Response.json({access_token:'fixture',expires_in:5});
      if(url.endsWith('/library_admin_list')) return Response.json({revision:3,pending:0,requests:0,backups:[],reports:[],
        anime:[{id:1,title:'A',numbers:['1'],sources:{}}]});
      return Response.json(4);
    }});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}});
  window.HTMLElement.prototype.scrollIntoView=()=>{};
  window.HTMLElement.prototype.reset=()=>{};
  window.HTMLElement.prototype.showModal=()=>{};
  window.HTMLElement.prototype.close=()=>{};
  window.HTMLSelectElement.prototype.add=function(el){this.append(el)};
  const submit=selector=>$(selector).onsubmit({preventDefault(){}});
  const idle=async()=>{ for(let i=0;i<100 && $('#login').inert;i++) await sleep(5); assert.ok(!$('#login').inert); };
  await import('../../../frontend/admin.js');
  await import('../../../frontend/recovery.js');
  try {
    $('#email').value='owner@example.org';
    $('#forgot').onclick();
    submit('#recover');
    await idle();
    assert.equal(requests[0].body.code_challenge_method,'s256');
    assert.equal(new URL(requests[0].url).searchParams.get('redirect_to'),location.href);
    $('.back').onclick();
    $('#password').value='fixture';
    submit('#login');
    await idle();
    assert.equal($('#library').hidden,false);
    $('#sync').onclick();
    await idle();
    assert.equal(requests.find(r=>r.body.operation==='sync').auth,'Bearer fixture');
    $('.danger').onclick();
    $('#confirm').onclick();
    assert.ok(!requests.some(r=>r.url.endsWith('/admin_delete_anime')));
    $('#phrase').value=$('strong').textContent;
    $('#phrase').oninput();
    $('#confirm').onclick();
    await idle();
    assert.deepEqual(requests.find(r=>r.url.endsWith('/admin_delete_anime')).body,{target_id:1,expected_revision:3});
  } finally { $('#logout').onclick(); }
  assert.equal($('#list').childElementCount,0);
});

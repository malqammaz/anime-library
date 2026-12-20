import test from 'node:test';
import assert from 'node:assert/strict';

test('cleanup must claim the URL after listing, then acknowledge the same ticket', async t => {
  process.env.SUPABASE_CATALOG_SECRET='fixture';
  process.env.GITHUB_TOKEN='fixture';
  const {cleanup}=await import('../../admin/cleanup.mjs');
  const url='https://github.com/malqammaz/anime-library/releases/download/episode-videos/episode-'+'a'.repeat(64)+'.mp4';
  const events=[];
  let restored=true, pending=true;
  t.mock.method(globalThis,'fetch',async (endpoint, options)=>{
    const body=JSON.parse(options.body || '{}');
    if(endpoint.endsWith('/admin_video_cleanup')) return Response.json(pending?[url]:[]);
    if(endpoint.endsWith('/releases/tags/episode-videos')) return Response.json({id:9});
    if(endpoint.includes('/assets?')){
      events.push('list');
      if(restored) pending=false;
      return Response.json([{browser_download_url:url,id:33}]);
    }
    if(endpoint.endsWith('/claim_video_deletion')){
      events.push('claim');
      assert.equal(body.file_url,url);
      return Response.json(pending?'test-ticket':null);
    }
    if(options.method==='DELETE'){
      assert.ok(endpoint.endsWith('/releases/assets/33'));
      events.push('remove');
      return new Response(null,{status:204});
    }
    if(endpoint.endsWith('/finish_video_deletion')){
      assert.deepEqual(body,{file_url:url,ticket:'test-ticket'});
      events.push('finish');
      pending=false;
      return Response.json(true);
    }
    throw Error('Unexpected request');
  });
  assert.equal(await cleanup(),0);
  assert.deepEqual(events,['list','claim']);
  events.length=0;
  restored=false;
  pending=true;
  assert.equal(await cleanup(),0);
  assert.deepEqual(events,['list','claim','remove','finish']);
});

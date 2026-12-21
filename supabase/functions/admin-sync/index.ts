const cors = {
  'Access-Control-Allow-Origin': 'https://malqammaz.github.io',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const reply = (value: unknown, status=200) => Response.json(value,{status,headers:cors});
const github = 'https://api.github.com/repos/malqammaz/anime-library/actions/';
const workflow = 'workflows/sync-library.yml';
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null,{headers:cors});
  if (req.method !== 'POST') return reply({},405);
  const auth = req.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return reply({},401);
  try {
    // PostgREST verifies the JWT and the RPC checks the confirmed library owner.
    const check = await fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/rpc/admin_sync_authorized',{
      method:'POST',headers:{apikey:Deno.env.get('SUPABASE_ANON_KEY')!,Authorization:auth,'Content-Type':'application/json'},body:'{}'
    });
    if (!check.ok || await check.json() !== true) return reply({},check.status===401?401:403);
    const secret = Deno.env.get('ANIME_SYNC_TOKEN');
    if (!secret) return reply({error:'setup'},503);
    const {action,id} = await req.json();
    const headers = {Authorization:'Bearer '+secret,Accept:'application/vnd.github+json',
      'X-GitHub-Api-Version':'2026-03-10','User-Agent':'anime-library-admin','Content-Type':'application/json'};
    async function api(path:string,body?:string) {
      const result = await fetch(github+path,{headers,method:body?'POST':'GET',body,signal:AbortSignal.timeout(10000)});
      if (!result.ok) throw Error([401,403].includes(result.status)?'permissions':'github');
      return result.json();
    }
    if (action==='status') {
      if (!Number.isSafeInteger(id) || id<1) return reply({},400);
      const run = await api('runs/'+id);
      if (run.path !== '.github/workflows/sync-library.yml') return reply({},404);
      return reply({id,status:run.status,conclusion:run.conclusion,started:run.run_started_at || run.created_at,updated:run.updated_at});
    }
    if (!['latest','start'].includes(action)) return reply({},400);
    const runs = await api(workflow+'/runs?branch=main&per_page=10');
    const active = runs.workflow_runs.find((r:{status:string})=>r.status!=='completed');
    if (active || action==='latest') {
      const run = active || runs.workflow_runs[0];
      return reply(run?{id:run.id,status:run.status,conclusion:run.conclusion,started:run.run_started_at || run.created_at,updated:run.updated_at}:{status:'empty'});
    }
    const run = await api(workflow+'/dispatches',JSON.stringify({ref:'main'}));
    if (!Number.isSafeInteger(run.workflow_run_id)) throw Error('github');
    return reply({id:run.workflow_run_id,status:'queued'});
  } catch (e) {
    return reply({error:e instanceof Error && e.message==='permissions'?'permissions':'github'},502);
  }
});
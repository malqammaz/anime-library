// Shared public configuration. Never put a service-role key in frontend code.
export const projectUrl='https://kkeccyhbpwevqfxpvuek.supabase.co';
export const publishableKey='sb_publishable_zn3FKbm7i5U3qX4m399n2g_3W7Wc1xu';
export async function callRpc(name,body={},options={}){
  const {apiKey=publishableKey,token,fetchImpl=fetch,timeout=10000,keepalive=false}=options;
  const accessToken=token;
  const response=await fetchImpl(projectUrl+'/rest/v1/rpc/'+name,{
    method:'POST',headers:{apikey:apiKey,'Content-Type':'application/json',...(accessToken&&{Authorization:'Bearer '+accessToken})},
    body:JSON.stringify(body),signal:AbortSignal.timeout(timeout),keepalive
  });
  if(!response.ok)throw Object.assign(new Error('Supabase RPC failed: '+name+' ('+response.status+')'),{status:response.status});
  return response.json();
}

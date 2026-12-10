// Shared public configuration. Never put a service-role key in frontend code.
export const projectUrl='https://kkeccyhbpwevqfxpvuek.supabase.co';
export const publishableKey='sb_publishable_zn3FKbm7i5U3qX4m399n2g_3W7Wc1xu';
const sessionKey='anime-library-auth-session-v3';
function getSession(){try{return JSON.parse(sessionStorage.getItem(sessionKey)||'null');}catch{return null;}}
function saveSession(session){try{if(session)sessionStorage.setItem(sessionKey,JSON.stringify(session));else sessionStorage.removeItem(sessionKey);}catch{}}
let refreshPromise;
async function authRequest(grant,body,fetchImpl=fetch){
  const response=await fetchImpl(projectUrl+'/auth/v1/token?grant_type='+grant,{method:'POST',headers:{apikey:publishableKey,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Object.assign(new Error('Could not authenticate'),{status:response.status});
  const data=await response.json();
  if(typeof data.access_token!=='string'||typeof data.refresh_token!=='string')throw new Error('Invalid session');
  saveSession({access_token:data.access_token,refresh_token:data.refresh_token,expires_at:Date.now()+Number(data.expires_in||3600)*1000,email:data.user?.email||getSession()?.email||''});
  return getSession();
}
export function currentSession(){const value=getSession();return value?{email:value.email}:null;}
export async function signIn(email,password){return authRequest('password',{email,password});}
export async function signOut(){const session=getSession();saveSession(null);if(session?.access_token)try{await fetch(projectUrl+'/auth/v1/logout',{method:'POST',headers:{apikey:publishableKey,Authorization:'Bearer '+session.access_token},signal:AbortSignal.timeout(5000)});}catch{}}
async function browserToken(fetchImpl){
  const session=getSession();
  if(!session)return undefined;
  if(session.expires_at>Date.now()+60000)return session.access_token;
  if(!refreshPromise)refreshPromise=authRequest('refresh_token',{refresh_token:session.refresh_token},fetchImpl).catch(error=>{if(error.status===400||error.status===401)saveSession(null);throw error;}).finally(()=>{refreshPromise=null;});
  return (await refreshPromise)?.access_token;
}
export async function callRpc(name,body={},options={}){
  const {apiKey=publishableKey,token,fetchImpl=fetch,timeout=10000,keepalive=false}=options;
  const accessToken=token||await browserToken(fetchImpl);
  const response=await fetchImpl(projectUrl+'/rest/v1/rpc/'+name,{
    method:'POST',headers:{apikey:apiKey,'Content-Type':'application/json',...(accessToken&&{Authorization:'Bearer '+accessToken})},
    body:JSON.stringify(body),signal:AbortSignal.timeout(timeout),keepalive
  });
  if(!response.ok)throw Object.assign(new Error('Supabase RPC failed: '+name+' ('+response.status+')'),{status:response.status});
  return response.json();
}

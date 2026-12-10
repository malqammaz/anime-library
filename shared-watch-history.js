import {callRpc} from './supabase-client.js';
export function createSharedWatchHistory(fetchImpl=fetch){
  let modern=true;
  async function request(body,legacyBody){
    if(modern)try{return await callRpc('public_watch_history_v3',body,{fetchImpl});}catch(error){if(error.status!==404)throw error;modern=false;}
    return callRpc('public_watch_history',legacyBody,{fetchImpl});
  }
  return {
    async load(){const keys=await request({},{});if(!Array.isArray(keys)||keys.some(k=>typeof k!=='string'))throw new Error('Invalid watch history');return keys;},
    async set(identity,watched){
      const {key,legacy}=typeof identity==='string'?{key:identity,legacy:identity}:identity;
      if(await request({episode:key,legacy,watched},{episode:legacy,watched})!==watched)throw new Error('Could not confirm watch history');
    }
  };
}

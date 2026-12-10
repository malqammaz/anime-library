import {callRpc,publishableKey} from './supabase-client.js';
export function createCatalogDatabase({apiKey=publishableKey,token,fetchImpl=fetch}={}){
  const call=(name,payload)=>callRpc(name,payload,{apiKey,token,fetchImpl,timeout:15000});
  return {
    maintain:(operation,confirmation)=>call('maintain_anime_catalog',{operation,confirmation}),
    load:()=>call('read_relational_catalog',{}),
    revision:()=>call('read_catalog_revision',{}),
    async save(document,revision){
      const next=await call('save_relational_catalog',{expected_revision:revision,document});
      if(next===null)throw Object.assign(new Error('تغيّرت المكتبة. أعد تحميلها قبل الحفظ.'),{status:409});
      return next;
    }
  };
}

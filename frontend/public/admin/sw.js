const cacheName='anime-admin-__BUILD__';
const home=self.registration.scope;
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  const response=await fetch(home,{cache:'reload'});
  if(!response.ok) throw Error('Admin shell unavailable');
  const html=await response.clone().text();
  const files=[...html.matchAll(/(?:href|src)="(\/anime-library\/assets\/[^"]+)"/g)].map(m=>m[1]);
  await cache.addAll([...new Set(files)]);
  await cache.put(home,response);
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith('anime-admin-')&&key!==cacheName) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request=event.request;
  const url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin)return;
  if(request.mode==='navigate' && url.pathname===new URL(home).pathname){
    event.respondWith(fetch(request).catch(()=>caches.match(home)));
  }else if(url.pathname.startsWith('/anime-library/assets/')){
    event.respondWith(caches.match(request).then(hit=>hit||fetch(request)));
  }
});

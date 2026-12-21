// Network-first navigation and immutable build assets only. Never cache Supabase or video requests.
const CACHE='anime-library-shell-v3';
const scope=new URL(self.registration.scope);
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE);try{const shell=await fetch(scope.href,{cache:'reload'});if(shell.ok){await cache.put(scope.href,shell.clone());const html=await shell.text();const assets=[...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)].map(m=>new URL(m[1],scope)).filter(url=>url.origin===scope.origin&&url.pathname.startsWith(scope.pathname+'assets/'));await Promise.allSettled(assets.map(url=>cache.add(url.href)));}}catch{}await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith('anime-library-shell-')&&name!==CACHE)await caches.delete(name);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
 if(url.pathname.startsWith(scope.pathname+'admin/')||url.pathname===scope.pathname+'admin.html')return;
 if(request.mode==='navigate'){
   // Keep a successful home shell for offline SPA navigation, never cache episode-player HTML under home.
   event.respondWith((async()=>{const cache=await caches.open(CACHE);try{const response=await fetch(request);if(response.ok&&url.pathname===scope.pathname)await cache.put(scope.href,response.clone());return response;}catch{if(url.pathname.endsWith('/video-player.html'))return new Response('Video requires an internet connection.',{status:503});return await cache.match(scope.href)||new Response('Offline',{status:503});}})());return;
 }
 if(url.pathname.startsWith(scope.pathname+'assets/')){
   event.respondWith((async()=>{const cache=await caches.open(CACHE);const cached=await cache.match(request);if(cached)return cached;const response=await fetch(request);if(response.ok)await cache.put(request,response.clone());return response;})());
 }
});

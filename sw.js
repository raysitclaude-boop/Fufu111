const CACHE_PREFIX='fujifield-';
const CACHE='fujifield-v5.16';
const SHELL='index.html';
const DATA=['data.enc','dataw.enc','datae.enc','users.json'];
const OPTIONAL=[...DATA,'manifest.json','apple-touch-icon.png'];
const scope=new URL(self.registration.scope);
const assetUrl=name=>new URL(name,scope).href;
const routes=new Map([SHELL,...OPTIONAL].map(name=>[new URL(name,scope).pathname,name]));
routes.set(scope.pathname,SHELL);

const temporary=response=>!response||response.status===408||response.status===429||response.status>=500;
const matchesAsset=(response,name)=>response.ok&&!response.redirected&&
  /text\/html/i.test(response.headers.get('content-type')||'')===(name===SHELL);
const offlineResponse=()=>new Response('FUJI Field is unavailable. Reconnect and try again.',{
  status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}
});

async function fetchAsset(request,name,cache){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),12000);
  try{
    const cacheMode=request.cache==='reload'?'reload':'no-cache';
    const response=await fetch(request,{cache:cacheMode,signal:controller.signal});
    if(!response.ok)return response;
    if(!matchesAsset(response,name))return null;
    if(cache)await cache.put(assetUrl(name),response.clone()).catch(()=>{});
    if(controller.signal.aborted)return null;
    return response;
  }catch(e){return null;}
  finally{clearTimeout(timer);}
}

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    const warm=name=>fetchAsset(new Request(assetUrl(name),{cache:'reload'}),name,cache);
    const shell=await warm(SHELL);
    if(!shell?.ok||!await cache.match(assetUrl(SHELL)))throw new Error('App shell could not be cached');
    const oldCaches=(await caches.keys()).filter(name=>name.startsWith(CACHE_PREFIX)&&name!==CACHE).reverse();
    await Promise.allSettled(OPTIONAL.map(async name=>{
      const response=await warm(name);
      if(!temporary(response))return;
      for(const oldCache of oldCaches){
        const cached=await caches.match(assetUrl(name),{cacheName:oldCache});
        if(cached&&matchesAsset(cached,name)){await cache.put(assetUrl(name),cached);break;}
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const names=await caches.keys();
    await Promise.all(names.filter(name=>name.startsWith(CACHE_PREFIX)&&name!==CACHE).map(name=>caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch',event=>{
  const {request}=event;
  const url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==scope.origin)return;
  const name=routes.get(url.pathname);
  if(!name)return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE).catch(()=>null);
    const cached=()=>cache?.match(assetUrl(name)).catch(()=>null);
    if(name!==SHELL&&!DATA.includes(name)){
      const response=await cached();
      if(response)return response;
    }
    const response=await fetchAsset(request,name,cache);
    if(!temporary(response))return response;
    return await cached()||response||offlineResponse();
  })());
});

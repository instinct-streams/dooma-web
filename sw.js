const V='dooma-web-1.0.0';
const FILES=['./','index.html','style.css','app.js','manifest.webmanifest','icon-192.png','icon-512.png','apple-touch-icon.png',
'lists.json','content_de.json','content_en.json','content_ma.json','content_su.json','content_vs.json','v2_facts.json','v2_stories.json'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  e.respondWith(caches.open(V).then(c=>c.match(e.request,{ignoreSearch:true}).then(hit=>{
    const net=fetch(e.request).then(r=>{if(r&&r.ok)c.put(e.request,r.clone());return r;}).catch(()=>hit);
    return hit||net;
  })));
});

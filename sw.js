// 第一次載入後把檔案存在機器裡，之後斷網也能開。模型等大檔案直接用存檔，其他檔案有網路時會更新。
const C = 'magic-fireplace-12', BIG = /\/(vendor|models)\//;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('magic-fireplace-') && n !== C).map(n => caches.delete(n)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const net = async () => { const r = await fetch(e.request, BIG.test(u.pathname) ? {} : { cache: 'no-cache' }); if (r.status === 200) { const c = await caches.open(C); e.waitUntil(c.put(e.request, r.clone())); } return r; };
  e.respondWith((async () => { const hit = () => caches.match(e.request, { ignoreSearch: true }); if (BIG.test(u.pathname)) return (await hit()) || net(); try { return await net(); } catch (x) { const r = await hit(); if (r) return r; throw x; } })());
});

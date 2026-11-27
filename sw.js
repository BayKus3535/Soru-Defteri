// Soru Defteri – çevrimdışı açılma (service worker)
// Görevi yalnızca uygulamanın sayfasını (index.html) telefonda saklamak.
// Sorulara, görsellere, IndexedDB'ye ve localStorage'a DOKUNMAZ.
//
// Strateji: önce internet. İnternet varsa her açılışta en yeni sürüm GitHub'dan alınır ve
// saklanan kopya güncellenir. İnternet yoksa (ya da 4 saniyede cevap gelmezse) saklanan kopya açılır.
const ON_EK = 'soru-defteri-';
const ONBELLEK = ON_EK + 'sayfa-v1';
const SAYFA = new URL('index.html', self.registration.scope).href;
const BEKLEME_MS = 4000;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    try { await sakla(await fetch(SAYFA, { cache: 'no-store' })); } catch {}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    // Yalnızca bu uygulamanın eski önbelleklerini sil (aynı adresteki başka projelere dokunma)
    for (const ad of await caches.keys()) if (ad.startsWith(ON_EK) && ad !== ONBELLEK) await caches.delete(ad);
    await self.clients.claim();
  })());
});

async function sakla(cevap){
  if (!cevap || !cevap.ok) return;
  // Yönlendirilmiş cevaplar Safari'de sayfa olarak verilemez; temiz bir kopya saklanır
  const temiz = new Response(await cevap.clone().blob(), { status: cevap.status, statusText: cevap.statusText, headers: cevap.headers });
  const c = await caches.open(ONBELLEK);
  await c.put(SAYFA, temiz);
}

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || r.mode !== 'navigate') return;          // yalnızca sayfa açılışları
  if (!r.url.startsWith(self.registration.scope)) return;
  const ag = fetch(r.url.split('#')[0], { cache: 'no-store' }).then(async c => {
    if (!c.ok) throw new Error('sunucu ' + c.status);
    await sakla(c.clone());                                             // yeni sürüm saklanır
    return c;
  });
  e.waitUntil(ag.catch(() => {}));                                      // yavaş gelse de saklama tamamlansın
  const temiz = async c => new Response(await c.blob(), { status: c.status, statusText: c.statusText, headers: c.headers });
  e.respondWith((async () => {
    const kopya = await caches.match(SAYFA);
    if (!kopya) return temiz(await ag);                                 // ilk açılış: internetten
    const zaman = new Promise(ok => setTimeout(() => ok(null), BEKLEME_MS));
    try {
      const ilk = await Promise.race([ag, zaman]);
      if (ilk) return temiz(ilk);
    } catch {}
    return kopya;                                                        // internet yok ya da çok yavaş
  })());
});

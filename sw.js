/* SnapSteal service worker: only receives photos shared to the installed app (Web Share Target).
   No offline caching: every other request goes straight to the network. */
const SHARE_CACHE = 'snapsteal-share';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname === '/share-target') {
    e.respondWith(receiveShare(e.request));
  }
});
async function receiveShare(req) {
  try {
    const form = await req.formData();
    const file = form.getAll('image').find(f => f && typeof f !== 'string' && f.size);
    const cache = await caches.open(SHARE_CACHE);
    if (file) {
      await cache.put('/shared-image', new Response(file, { headers: { 'Content-Type': file.type || 'image/jpeg' } }));
      return Response.redirect('/?share=image', 303);
    }
    /* Instagram, TikTok and Pinterest usually share a link, not the photo */
    const link = [form.get('url'), form.get('text'), form.get('title')].map(v => typeof v === 'string' ? v : '').join(' ').match(/https?:\/\/\S+/);
    const host = link ? new URL(link[0]).hostname.replace(/^www\./, '') : '';
    return Response.redirect('/?share=link' + (host ? '&from=' + encodeURIComponent(host) : ''), 303);
  } catch (err) {
    return Response.redirect('/?share=error', 303);
  }
}

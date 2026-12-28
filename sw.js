// Every release must change VERSION: it is what makes an installed app fetch the new files.
// A release is downloaded whole into its own cache and pages are only ever served from that
// cache, so old and new files never mix, and a slow, stalled or failing server is never waited for.
const VERSION = '11';
const CACHE = `organisation-v${VERSION}`;
const FILES = ['index.html', 'app.css', 'app.js', 'haptics.js', 'motion.js', 'log.js', 'plan.js', 'sync.js', 'manifest.webmanifest',
  'fonts/plex-400.woff2', 'fonts/plex-500.woff2', 'fonts/plex-600.woff2', 'fonts/plex-700.woff2',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png'];

// The version in the address is new with each release, so no cache on the way can answer with an old file.
async function download() {
  const got = await Promise.all(FILES.map((f) => fetch(`${f}?v=${VERSION}`, { cache: 'reload' })));
  if (got.some((res) => !res.ok)) throw new Error('This release did not download');
  // if yet another release landed meanwhile, some files could be from that one: leave it to its own sw.js
  const now = await fetch(`sw.js?at=${Date.now()}`, { cache: 'reload' });
  if (!now.ok || !(await now.text()).includes(`VERSION = '${VERSION}'`)) throw new Error('A newer release is out');
  const cache = await caches.open(CACHE);
  await Promise.all(got.map((res, i) => cache.put(FILES[i], res)));
}
self.addEventListener('install', (e) => e.waitUntil(download().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('organisation-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const wanted = e.request.mode === 'navigate' ? 'index.html' : e.request;
  e.respondWith(caches.open(CACHE).then((c) => c.match(wanted, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
});

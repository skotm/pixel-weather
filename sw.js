// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// Service worker: the app shell is precached so the app opens offline;
// the forecast itself is never cached here. Weather JSON comes straight
// from the Japan Meteorological Agency and the app keeps its own
// last-fetched copy in localStorage, labelled as such — caching it here
// too could show an old forecast as if it were new.
//
// Bump VERSION on every deploy that changes a precached file, together
// with APP_VERSION in src/update.js (tests/update.test.js keeps them
// equal; the sheet shows it as the current version). The new worker
// precaches the whole shell under the new name and then waits: the page
// shows an update banner (src/update.js, src/app.js) and only when the
// user taps 更新する does it post SKIP_WAITING, this worker takes over,
// and the page reloads once — so the shell still swaps as a set, but
// never under the user's fingers.
const VERSION = 'v18';
const CACHE = `pixel-weather-${VERSION}`;

// Everything the shell needs, relative to this file so a subpath
// (GitHub Pages project site) works unchanged. tests/pwa.test.js checks
// this list against the files actually in the repository.
const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  // ライセンス全文（≡シート「出典・ライセンス」から開く。合計約39KBで、
  // オフラインでも読めるようにシェルと一緒に持つ）
  './LICENSE',
  './src/print/LICENSE',
  './assets/fonts/LICENSE.txt',
  './assets/app.css',
  './assets/fonts.css',
  './assets/fonts/pixelmplus12-regular-base.woff2',
  './assets/fonts/pixelmplus12-regular-kanji-1.woff2',
  './assets/fonts/pixelmplus12-regular-kanji-2.woff2',
  './assets/fonts/pixelmplus12-bold-base.woff2',
  './assets/fonts/pixelmplus12-bold-kanji-1.woff2',
  './assets/fonts/pixelmplus12-bold-kanji-2.woff2',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './src/app.js',
  './src/conditions.js',
  './src/geocoding.js',
  './src/i18n.js',
  './src/jma.js',
  './src/openmeteo.js',
  './src/searchbar.js',
  './src/settings.js',
  './src/sun.js',
  './src/units.js',
  './src/update.js',
  './src/viewport.js',
  './src/print/card.js',
  './src/print/painter.js',
  './src/print/print.js',
  './src/print/scene.js',
  './src/ui/icon-art.js',
  './src/ui/icons.js',
  './src/ui/pixel-icons.js',
  './src/ui/rows.js',
];

self.addEventListener('install', (event) => {
  // No skipWaiting here: an updated worker waits until the page's
  // update banner is tapped (see the message listener below). The very
  // first install has nothing to wait behind and activates at once.
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Cross-origin (the forecast JSON included) goes straight to the
  // network, untouched and uncached.
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Network-first: a fresh page when there is one, the cached shell
    // when there is not.
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('./index.html', copy));
          return response;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true })),
    );
    return;
  }

  // Static assets: cache-first, refreshed in the background
  // (stale-while-revalidate). Within one VERSION the shell is already
  // precached as a set, so this only picks up same-version fixes.
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const network = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached ?? network;
    }),
  );
});

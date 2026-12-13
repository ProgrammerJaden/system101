const APP_VERSION = '39';
const CACHE_NAME = `daylight-club-shell-v${APP_VERSION}`;
const APP_SHELL = [
  './',
  './index.html',
  './HTML.html',
  './landing.html',
  './settings.html',
  `./service-worker.js?v=${APP_VERSION}`,
  `./styles.css?v=${APP_VERSION}`,
  `./script.js?v=${APP_VERSION}`,
  `./settings.js?v=${APP_VERSION}`,
  './modules/shared-utils.js',
  './modules/sync-auth.js',
  './modules/tasks.js',
  './modules/habits.js',
  './modules/calendar.js',
  './modules/diary.js',
  './modules/inventory.js',
  './modules/notes.js',
  './modules/finance.js',
  './modules/pomodoro.js',
  './modules/profile-stats.js',
  `./modules/dashboard-view.js?v=${APP_VERSION}`,
  `./modules/toast.js?v=${APP_VERSION}`,
  `./supabase-config.js?v=${APP_VERSION}`,
  `./manifest.webmanifest?v=${APP_VERSION}`,
  `./daylight-logo.png?v=${APP_VERSION}`,
  './daylight-logo.png',
  './daylight-icon-192.png',
  './daylight-icon-512.png',
  './daylight-icon-maskable.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith('daylight-club-shell-') && key !== CACHE_NAME)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    const legacyPage = url.pathname.toLowerCase().split('/').pop();
    if (legacyPage === 'journal.html') {
      const destination = new URL('./index.html', url);
      destination.hash = 'journal-page';
      event.respondWith(Promise.resolve(Response.redirect(destination.toString(), 302)));
      return;
    }

    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          return response;
        })
        .catch(async () => await caches.match(request) || await caches.match('./index.html'))
    );
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response.ok) {
        const copy = response.clone();
        void caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    } catch (error) {
      return Response.error();
    }
  })());
});
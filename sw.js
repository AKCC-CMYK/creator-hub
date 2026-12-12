const CACHE = 'creator-hub-v2'
const SHELL = [
  './',
  './index.html',
  './assets/app.css',
  './assets/app.js',
  './assets/icon.svg',
  './manifest.webmanifest',
]

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // 鑱氬悎鏁版嵁锛氱綉缁滀紭鍏堬紝绂荤嚎鍥為€€缂撳瓨
  if (url.pathname.endsWith('/data/feed.json')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {})
          return response
        })
        .catch(() => caches.match(request).then(hit => hit || Response.error()))
    )
    return
  }

  // 闈欐€佽祫婧愶細缂撳瓨浼樺厛
  event.respondWith(
    caches.match(request).then(hit => hit || fetch(request).then((response) => {
      const copy = response.clone()
      caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {})
      return response
    }).catch(() => hit || Response.error()))
  )
})


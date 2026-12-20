// Keeps a wall display's page on the device, so it comes back after a power cut with no internet. It is registered for
// `/<slug>/display` only (src/features/display/offline.ts), so no other page goes through it. The schedule itself is
// kept by the page (useShulFeed).
const CACHE = 'beitecha-display'
const SHELL = '/__display-shell'
const WAIT_MS = 12_000
const isBuilt = (path) => path.startsWith('/_expo/') || path.startsWith('/assets/')
const scriptOf = (html) => (html.match(/src="(\/_expo\/[^"]+\.js)"/) || [])[1]
// A file that's gone is answered with the page itself, which must never be kept as the file.
const isFile = (res) => res.ok && !(res.headers.get('content-type') || '').includes('text/html')

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

async function file(cache, url) {
  const kept = await cache.match(url)
  if (kept) return kept
  const res = await fetch(url)
  if (isFile(res)) await cache.put(url, res.clone())
  return res
}

/** The page running now works: keep it with everything it loaded, and let the last one go. */
async function keep(urls, address) {
  const cache = await caches.open(CACHE)
  const res = await fetch(address, { cache: 'no-store' })
  const html = await res.clone().text()
  const script = scriptOf(html)
  // A newer build is out than the one running; it is kept once it has run.
  if (!res.ok || !script || !urls.includes(script)) return
  for (const url of urls) if (!isFile(await file(cache, url))) return
  await cache.put(SHELL, res)
  for (const req of await cache.keys()) {
    const { pathname } = new URL(req.url)
    if (isBuilt(pathname) && !urls.includes(pathname)) await cache.delete(req)
  }
}

/** The newest page, but only once its code is here too; else the one that last worked. */
async function page(request) {
  const cache = await caches.open(CACHE)
  const kept = await cache.match(SHELL)
  if (!kept) return fetch(request)
  const fresh = (async () => {
    const res = await fetch(request)
    const script = scriptOf(await res.clone().text())
    if (!res.ok || !script || !isFile(await file(cache, script))) throw new Error('not our page')
    return res
  })()
  const late = new Promise((done) => setTimeout(() => done(kept), WAIT_MS))
  return Promise.race([fresh.catch(() => kept), late])
}

self.addEventListener('message', (e) => {
  if (e.data && Array.isArray(e.data.keep))
    e.waitUntil(keep(e.data.keep, e.data.address).catch(() => {}))
})

self.addEventListener('fetch', (e) => {
  const { request } = e
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (request.mode === 'navigate') e.respondWith(page(request))
  else if (isBuilt(url.pathname))
    e.respondWith(caches.open(CACHE).then((cache) => file(cache, url.pathname)))
})

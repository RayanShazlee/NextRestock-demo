/* Build scripts stamp this identifier so the browser detects every asset update. */
const RELEASE = "44771b81078a1a5f38d19b22475c744aa90eeeaaa5d9578c06f8796b90a7ea9b";
const SCOPE = self.registration.scope;
const PREFIX = "namma-web/" + SCOPE + "/";
const CACHE = PREFIX + RELEASE;
const INDEX = new URL("cache-index.json", SCOPE).href;
const HOME = new URL("index.html", SCOPE).href;

function releasePath(path) {
  const url = new URL(path, SCOPE);
  if (!url.href.startsWith(SCOPE) || url.origin !== self.location.origin || url.search || url.hash) {
    throw new Error("Invalid offline asset path.");
  }
  return url.href;
}

async function verified(url, entry) {
  // Static hosts can redirect index.html and privacy.html to clean local URLs.
  const response = await fetch(url, {cache: "no-store", credentials: "same-origin", mode: "same-origin", redirect: "follow"});
  if (!response.url.startsWith(SCOPE)) throw new Error("Offline file redirected outside the app.");
  if (!response.ok) throw new Error("Could not download " + entry.path);
  const bytes = await response.clone().arrayBuffer();
  if (bytes.byteLength !== entry.bytes) throw new Error("Download size changed for " + entry.path);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
  if (hex !== entry.sha256) throw new Error("Offline checksum changed for " + entry.path);
  if (response.redirected) {
    // Serve a normal response even for offline navigations in manual-redirect mode.
    const headers = new Headers(response.headers);
    headers.delete("Content-Encoding");
    headers.delete("Content-Length");
    return new Response(bytes, {status: response.status, headers});
  }
  return response;
}

let installation;
function prepare() {
  if (!installation) installation = installRelease().finally(() => { installation = undefined; });
  return installation;
}

async function installRelease() {
  const cache = await caches.open(CACHE);
  // The index is written last. Its presence means all files in this release were saved.
  if (await cache.match(INDEX)) return cache;
  const response = await fetch(INDEX, {cache: "no-store", credentials: "same-origin", redirect: "error"});
  if (!response.ok) throw new Error("The offline asset list is unavailable.");
  const index = await response.clone().json();
  if (index.release !== RELEASE || !Array.isArray(index.assets) ||
      !index.assets.some(asset => asset.path === "index.html")) {
    throw new Error("A different release is being deployed. Retry the installation.");
  }
  let position = 0;
  async function download() {
    while (position < index.assets.length) {
      const entry = index.assets[position++];
      const url = releasePath(entry.path);
      await cache.put(url, await verified(url, entry));
    }
  }
  // Bound parallel reads of the larger runtime files on counter phones.
  const downloads = await Promise.allSettled([download(), download(), download()]);
  const failed = downloads.find(result => result.status === "rejected");
  if (failed) {
    await caches.delete(CACHE);
    throw failed.reason;
  }
  try {
    await cache.put(INDEX, response);
  } catch (error) {
    await caches.delete(CACHE);
    throw error;
  }
  return cache;
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    await prepare();
    // All release files are verified and ready. Open tills keep their current
    // page and basket; the next navigation can immediately use the new release.
    await self.skipWaiting();
  })());
});
const legacyPreferenceCaches = new Set([
  "namma-push-consent/v1/" + SCOPE,
  "namma-push-language/v1/" + SCOPE,
]);

function isRetiredNotice(notice) {
  return notice.data?.type === "shared-stock-push" ||
    (notice.data?.type === "stock-alerts" && notice.data.workspace === "shared") ||
    notice.tag === "namma-shared-stock-alerts";
}

async function closeRetiredNotices() {
  if (!self.registration.getNotifications) return;
  try {
    for (const notice of await self.registration.getNotifications()) {
      if (isRetiredNotice(notice)) notice.close();
    }
  } catch {
    // Some browsers deny notification access after a permission change.
  }
}

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name =>
      (name.startsWith(PREFIX) && name !== CACHE) || legacyPreferenceCaches.has(name)
    ).map(name => caches.delete(name)));
    await closeRetiredNotices();
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Previously opened counters may still try the retired API, including writes.
  if (url.pathname === "/api/shared" || url.pathname.startsWith("/api/shared/")) {
    event.respondWith(new Response(request.method === "HEAD" ? null : JSON.stringify({
      error: "Shared counters are retired. Open My shop on this device."
    }), {status: 410, headers: {"Content-Type": "application/json", "Cache-Control": "no-store"}}));
    return;
  }
  if (request.method !== "GET" || !request.url.startsWith(SCOPE)) return;
  const canonical = url.origin + url.pathname;
  // Shop and page selections live in the query/hash of the cached entry document.
  const target = canonical === SCOPE ? HOME : canonical;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(target);
    if (hit) return hit;
    if (request.mode === "navigate" && !url.pathname.endsWith("/")) {
      const cleanPage = await cache.match(target + ".html");
      if (cleanPage) return cleanPage;
    }
    const ready = await prepare();
    const marker = await ready.match(INDEX);
    const index = await marker.json();
    const entry = index.assets.find(asset => releasePath(asset.path) === target);
    if (entry) {
      const repaired = await verified(target, entry);
      await ready.put(target, repaired.clone());
      return repaired;
    }
    return fetch(request);
  })());
});

self.addEventListener("notificationclick", event => {
  const notice = event.notification;
  if (isRetiredNotice(notice)) {
    notice.close();
    return;
  }
  if (notice.data?.type !== "stock-alerts" || notice.data.workspace !== "live") return;
  notice.close();
  // Never replace an open till or its unfinished form.
  event.waitUntil(self.clients.openWindow(new URL("index.html#live/alerts", SCOPE).href));
});

const CACHE = "modlibrary-v4";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "ping-proxy") {
    if (event.ports && event.ports[0]) event.ports[0].postMessage({ type: "pong-proxy" });
    else if (event.source) event.source.postMessage({ type: "pong-proxy" });
  }
});
function safeName(name) {
  return String(name || "file.bin").replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
}
async function proxyDownload(u, filename) {
  try {
    const src = new URL(u);
    if (src.protocol !== "https:" || src.hostname !== "cdn.modrinth.com") {
      return new Response("Forbidden", { status: 403 });
    }
    const up = await fetch(src.href, { mode: "cors", credentials: "omit" });
    if (!up.ok || !up.body) return new Response("Download error " + up.status, { status: up.status || 502 });
    const headers = new Headers();
    headers.set("Content-Type", up.headers.get("content-type") || "application/octet-stream");
    headers.set("Content-Disposition", 'attachment; filename="' + safeName(filename) + '"; filename*=UTF-8\'\'' + encodeURIComponent(String(filename || "file.bin")));
    const len = up.headers.get("content-length");
    if (len) headers.set("Content-Length", len);
    headers.set("Cache-Control", "no-store");
    return new Response(up.body, { status: 200, headers });
  } catch (e) {
    return new Response("Download failed", { status: 502 });
  }
}
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith("/dl") && url.searchParams.get("u")) {
    event.respondWith(proxyDownload(url.searchParams.get("u"), url.searchParams.get("f") || "file.bin"));
    return;
  }
  const isPage = event.request.mode === "navigate" || event.request.destination === "document" || url.pathname.endsWith("/") || url.pathname.endsWith(".html");
  if (isPage) {
    const freshUrl = new URL(event.request.url);
    freshUrl.searchParams.set("_fresh", Date.now());
    event.respondWith(
      fetch(freshUrl.href, { cache: "no-store" })
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
          return response;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }
  event.respondWith(
    fetch(event.request, { cache: "no-store" }).then((response) => {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
      return response;
    }).catch(() => caches.match(event.request))
  );
});

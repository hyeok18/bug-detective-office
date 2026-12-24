// 탐정 도일남의 버그 사무소 — 오프라인 지원
// 잘 안 바뀌는 큰 파일(파이썬 엔진, 글꼴)은 저장해 둔 것을 바로 쓰고,
// 사이트 파일은 항상 새것을 먼저 받아 본 뒤 인터넷이 안 될 때만 저장해 둔 것을 쓴다.
// vendor/ 안의 파일을 바꾸면 VENDOR 이름을 올려야 새 파일이 전달된다.
const VENDOR = "bdo-vendor-1";
// index.html의 ?v= 숫자와 같아야 한다. 숫자가 바뀌면 저장해 둔 것을 통째로 새로 받아서, 옛 판 파일이 새 판에 섞이지 않는다.
const SITE = "bdo-site-19";
const FIRST = ["./", "style.css", "quack.js", "glossary.js", "highlight.js", "app.js", "home.js", "cctv.js", "predict.js", "exam.js", "team.js", "concepts.js", "class-extract.js",
  "class.js", "extras.js", "worker.js", "engine/detective.py", "assets/brown.webp", "assets/brown-small.png",
  "data/programs.json", "data/engine.json", "data/quizzes.json"];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(SITE);
    const fresh = (urls) => cache.addAll(urls.map((u) => new Request(u, { cache: "no-cache" })));
    await fresh(FIRST);
    const programs = await (await cache.match("data/programs.json")).json();
    await fresh(programs.map((p) => `data/cases/${p.id}.json`));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("bdo-") && k !== VENDOR && k !== SITE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(url.pathname.includes("/vendor/") ? cacheFirst(e.request) : networkFirst(e.request));
});

async function cacheFirst(req) {
  const cache = await caches.open(VENDOR);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.status === 200) cache.put(req, res.clone()).catch(() => { /* 저장 공간 부족 */ });
  return res;
}
async function networkFirst(req) {
  const cache = await caches.open(SITE);
  try {
    const res = await fetch(req, req.mode === "navigate" ? undefined : { cache: "no-cache" });
    if (res.status === 200) cache.put(req, res.clone()).catch(() => { /* 저장 공간 부족 */ });
    return res;
  } catch (err) {
    const hit = await cache.match(req) || await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

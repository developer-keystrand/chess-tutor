// Works offline: serves one complete set of files, and swaps the whole set when a new version is out.
// VERSION is a fingerprint of the files. After any change run: node tools/stamp_version.mjs
const VERSION = "chess-tutor-0111772ca1";
const FILES = ["./", "index.html", "style.css", "app.js", "board.js", "lesson.js", "lessons.js", "path.js", "progress.js", "puzzles.js", "tutor.js", "version.js",
  "lib/chess.js", "manifest.webmanifest", "licences.txt", "icon.svg", "icon-180.png", "icon-192.png", "icon-512.png",
  ...["w", "b"].flatMap((c) => [..."KQRBNP"].map((p) => `pieces/${c}${p}.svg`))];

self.addEventListener("install", (e) => {
  // cache: "reload" skips the browser's own cache, which could hand back files from the previous version.
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  // Other apps can share this address, so only remove our own old versions.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("chess-tutor-") && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION)
    .then((c) => c.match(e.request, { ignoreSearch: true }))
    .then((hit) => hit || fetch(e.request)));
});

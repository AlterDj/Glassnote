import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

/**
 * Writes `sw.js`, the worker that makes the installed app open with no connection.
 * It is generated at build time because it needs the exact list of built files:
 * their names carry content hashes, so a new build is a new list and a new cache.
 */
function offlineWorker(): Plugin {
  return {
    name: 'glassnote-offline-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter((name) => !name.endsWith('.map'));
      // Big files only some people need (the 20 MB spelling checker) are saved the first
      // time they are fetched, not when the app is installed.
      const later = files.filter((name) => name.endsWith('.wasm'));
      const now = files.filter((name) => !later.includes(name));
      const shell = ['./', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
      // Any change to the file list changes the cache name, which retires the old cache.
      let hash = 0;
      for (const ch of files.join('|')) hash = (Math.imul(hash, 31) + ch.charCodeAt(0)) | 0;
      const source = `const CACHE = 'glassnote-${(hash >>> 0).toString(36)}';
// Saved copies are matched by address alone: servers that answer with a Vary header
// would otherwise make the saved script look like a different file.
const MATCH = { cacheName: CACHE, ignoreVary: true };
const FILES = ${JSON.stringify([...shell, ...now])};
const LATER = ${JSON.stringify(later)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  // The page itself: fresh when online, so updates arrive; the saved copy when not.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('./', MATCH)));
    return;
  }
  // Everything else is named by its contents, so a saved copy is always the right one.
  const later = LATER.some((name) => request.url.endsWith('/' + name));
  event.respondWith(
    caches.match(request, MATCH).then(
      (hit) =>
        hit ??
        fetch(request).then((res) => {
          if (later && res.ok) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
          }
          return res;
        }),
    ),
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  // Relative addresses, so the build works from any folder of a site (GitHub Pages included).
  base: './',
  plugins: [react(), offlineWorker()],
  // The spelling checker finds its WebAssembly file beside its own code, which pre-bundling would move.
  optimizeDeps: { exclude: ['harper.js'] },
  // `@/x` is `src/x`, from anywhere.
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    // Listen on the local network so the phone can open the dev build over Wi-Fi.
    host: true,
    port: 5173,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});

// Minimal service worker: lets browsers offer "Install app". It deliberately caches NOTHING, so results,
// fees and other private data are never stored on the device by the worker and users always get the latest version.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* network only */ });

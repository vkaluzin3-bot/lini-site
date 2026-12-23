/* LINI app-shell cache: show the last downloaded app immediately on weak mobile connections.
   Network refresh runs in the background so new deployments replace the cached shell. */
const LINI_SHELL_CACHE = 'lini-shell-v12';
const LINI_FIREBASE_CACHE = 'lini-firebase-sdk-v1';
const LINI_SHELL_URL = new URL('./', self.registration.scope).href;

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(LINI_SHELL_CACHE)
      .then(function(cache) {
        return cache.add(new Request(LINI_SHELL_URL, { cache: 'reload' })).catch(function() {});
      })
      .then(function() { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(keys.filter(function(key) {
        return key.indexOf('lini-shell-') === 0 && key !== LINI_SHELL_CACHE;
      }).map(function(key) { return caches.delete(key); }));
    }).then(function() { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function(event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url = new URL(request.url);

  /* Firebase's versioned SDK files are immutable. Keep a local copy so a
     weak or missing mobile connection does not block the next app launch. */
  if (url.origin === 'https://www.gstatic.com' &&
      url.pathname.indexOf('/firebasejs/10.14.1/') !== -1 &&
      request.destination === 'script') {
    event.respondWith((async function() {
      var cache = await caches.open(LINI_FIREBASE_CACHE);
      var cached = await cache.match(request);
      if (cached) {
        event.waitUntil(fetch(request).then(function(response) {
          if (response && response.ok) cache.put(request, response.clone()).catch(function() {});
        }).catch(function() {}));
        return cached;
      }
      var response = await fetch(request);
      if (response && (response.ok || response.type === 'opaque')) {
        cache.put(request, response.clone()).catch(function() {});
      }
      return response;
    })());
    return;
  }

  if (request.mode !== 'navigate') return;
  var scopeUrl = new URL(self.registration.scope);
  if (url.origin !== scopeUrl.origin || url.pathname.indexOf(scopeUrl.pathname) !== 0) return;

  /* Prefer the latest deployed app shell on every launch. The cached copy is
     only a fallback when the network is unavailable, not the normal response. */
  var shellNetworkPromise = fetch(request, { cache: 'no-store' }).then(function(response) {
    if (response && response.ok) {
      caches.open(LINI_SHELL_CACHE).then(function(cache) {
        return cache.put(LINI_SHELL_URL, response.clone());
      }).catch(function() {});
    }
    return response;
  });
  event.waitUntil(shellNetworkPromise.then(function() {}).catch(function() {}));
  event.respondWith((async function() {
    var cache = await caches.open(LINI_SHELL_CACHE);
    var cached = await cache.match(LINI_SHELL_URL);
    if (cached) {
      var fallbackTimer = new Promise(function(resolve) {
        setTimeout(function() { resolve(cached); }, 2200);
      });
      return Promise.race([shellNetworkPromise, fallbackTimer]).then(function(response) {
        return response && response.ok ? response : cached;
      }).catch(function() { return cached; });
    }
    var firstResponse = await shellNetworkPromise;
    if (firstResponse) return firstResponse;
    throw new Error('LINI app shell is not available on network or in cache');
  })());
});

/* LINI Firebase Cloud Messaging service worker.
   FCM displays notification payloads automatically in the background.
   Register notificationclick before importing Firebase Messaging. */
self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  const raw = event.notification.data || {};
  const fcm = raw.FCM_MSG || {};
  const data = fcm.data || raw;
  const requested = data.url || data.link || (data.chatId ? './?openChat=' + encodeURIComponent(data.chatId) : './');
  const targetUrl = new URL(requested, self.location.href).href;
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(clientList) {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client.focus().then(function(focused) {
            if (focused && 'navigate' in focused && focused.url !== targetUrl) {
              return focused.navigate(targetUrl);
            }
            return focused;
          });
        }
      }
      return clients.openWindow(targetUrl);
    })
  );
});

importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyBSLzmOF85i4tD0QAvrSX-BcqpgCpEb5lE",
  authDomain: "lini-a1bcf.firebaseapp.com",
  projectId: "lini-a1bcf",
  storageBucket: "lini-a1bcf.firebasestorage.app",
  messagingSenderId: "332555890216",
  appId: "1:332555890216:web:a2fb9d3705cd1c45444f1d"
});

firebase.messaging();

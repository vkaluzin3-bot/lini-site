/* LINI app-shell cache: show the last downloaded app immediately on weak mobile connections.
   Network refresh runs in the background so new deployments replace the cached shell. */
const LINI_SW_VERSION = 'v42';
const LINI_SHELL_CACHE = 'lini-shell-v42';
const LINI_FIREBASE_CACHE = 'lini-firebase-sdk-v2';
const LINI_SHELL_URL = new URL('./', self.registration.scope).href;

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(LINI_SHELL_CACHE)
      .then(function(cache) {
        /* Do not activate a new worker or delete the previous working shell
           unless this release was actually cached successfully. */
        return cache.add(new Request(LINI_SHELL_URL, { cache: 'reload' }))
          .then(function() {
            return cache.addAll([
              new Request(new URL('./lini-chat-backend.js', self.registration.scope).href, { cache: 'reload' }),
              new Request(new URL('./lini-firebase-auth-script.js', self.registration.scope).href, { cache: 'reload' }),
              new Request(new URL('./lini-message-actions-v21.js', self.registration.scope).href, { cache: 'reload' }),
              new Request(new URL('./lini-cloudinary-media-integration.js', self.registration.scope).href, { cache: 'reload' }),
              new Request(new URL('./lini-voice-messages-v2.js', self.registration.scope).href, { cache: 'reload' }),
              new Request(new URL('./lini-video-file-and-trim-script.js', self.registration.scope).href, { cache: 'reload' }),
              new Request(new URL('./lini-media-hub-script.js', self.registration.scope).href, { cache: 'reload' }),
              new Request(new URL('./lini-mirror-v2.js', self.registration.scope).href, { cache: 'reload' }),
              new Request(new URL('./lini-video-circles-v3-script.js', self.registration.scope).href, { cache: 'reload' }),
              new Request(new URL('./lini-micro-interactions-v1.js', self.registration.scope).href, { cache: 'reload' })
            ]);
          });
      })
      .then(function() {
        /* Keep updates waiting until the user explicitly taps the Update control. */
      })
  );
});

self.addEventListener('message', function(event) {
  if (event.data && event.data.type === 'LINI_SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    /* Only old app-shell caches are removed. Avatar caches, Firebase SDK cache,
       localStorage and Firestore IndexedDB persistence are deliberately untouched. */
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
      url.pathname.indexOf('/firebasejs/13.5.1/') !== -1 &&
      request.destination === 'script') {
    /* Firebase SDK URLs include an exact version and are immutable. Once
       cached, serve them locally instead of downloading them again on every
       launch just to revalidate identical bytes. */
    event.respondWith((async function() {
      var cache = await caches.open(LINI_FIREBASE_CACHE);
      var cached = await cache.match(request);
      if (cached) return cached;
      var response = await fetch(request);
      if (response && response.ok) {
        await cache.put(request, response.clone()).catch(function() {});
      }
      return response;
    })());
    return;
  }

  /* The large chat backend is a separate immutable-per-release asset.
     Cache it with the app shell so repeat launches and offline starts do not
     need another network round trip for the main chat logic. */
  var liniScopePath = new URL(self.registration.scope).pathname;
  var liniCachedAssetNames = ["lini-chat-backend.js","lini-firebase-auth-script.js","lini-message-actions-v21.js","lini-cloudinary-media-integration.js","lini-voice-messages-v2.js","lini-video-file-and-trim-script.js","lini-media-hub-script.js","lini-mirror-v2.js","lini-video-circles-v3-script.js","lini-micro-interactions-v1.js"];
  if (url.origin === self.location.origin &&
      url.pathname.indexOf(liniScopePath) === 0 &&
      liniCachedAssetNames.indexOf(url.pathname.slice(liniScopePath.length)) !== -1) {
    event.respondWith(caches.open(LINI_SHELL_CACHE).then(async function(cache) {
      var cached = await cache.match(request);
      if (cached) return cached;
      var response = await fetch(request);
      if (response && response.ok) await cache.put(request, response.clone()).catch(function() {});
      return response;
    }));
    return;
  }

  if (request.mode !== 'navigate') return;
  var scopeUrl = new URL(self.registration.scope);
  if (url.origin !== scopeUrl.origin || url.pathname.indexOf(scopeUrl.pathname) !== 0) return;

  /* Cache-first navigation: return the last working app shell immediately.
     Refresh the cache in the background so weak mobile data never blocks launch. */
  var cachePromise = caches.open(LINI_SHELL_CACHE);
  var refreshPromise = cachePromise.then(async function(cache) {
    try {
      var previous = await cache.match(LINI_SHELL_URL);
      var response = await fetch(request, { cache: 'no-store' });
      if (response && response.ok) {
        var previousVersion = previous && (previous.headers.get('etag') || previous.headers.get('last-modified'));
        var nextVersion = response.headers.get('etag') || response.headers.get('last-modified');
        var shellChanged = !!(previous && previousVersion && nextVersion && previousVersion !== nextVersion);
        await cache.put(LINI_SHELL_URL, response.clone()).catch(function() {});
        if (shellChanged) {
          var windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
          windows.forEach(function(client) {
            client.postMessage({ type: 'LINI_APP_SHELL_UPDATED', version: LINI_SW_VERSION });
          });
        }
      }
      return response;
    } catch (error) {
      return null;
    }
  });
  event.waitUntil(refreshPromise.then(function() {}));
  event.respondWith(cachePromise.then(function(cache) {
    return cache.match(LINI_SHELL_URL).then(function(cached) {
      if (cached) return cached;
      return refreshPromise.then(function(response) {
        if (response) return response;
        throw new Error('LINI app shell is not available on network or in cache');
      });
    });
  }));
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

importScripts('https://www.gstatic.com/firebasejs/13.5.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyBSLzmOF85i4tD0QAvrSX-BcqpgCpEb5lE",
  authDomain: "lini-a1bcf.firebaseapp.com",
  projectId: "lini-a1bcf",
  storageBucket: "lini-a1bcf.firebasestorage.app",
  messagingSenderId: "332555890216",
  appId: "1:332555890216:web:a2fb9d3705cd1c45444f1d"
});

firebase.messaging();

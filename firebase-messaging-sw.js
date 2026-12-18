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

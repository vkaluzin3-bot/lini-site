/* LINI Firebase Cloud Messaging service worker */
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

const messaging = firebase.messaging();

messaging.onBackgroundMessage(function(payload) {
  const notification = payload.notification || {};
  const data = payload.data || {};
  const title = notification.title || data.title || 'Новое сообщение в LINI';
  const options = {
    body: notification.body || data.body || 'У тебя новое сообщение.',
    icon: './lini-icon.png',
    badge: './lini-icon.png',
    data: { url: data.url || './', chatId: data.chatId || '' }
  };
  return self.registration.showNotification(title, options);
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  const targetUrl = new URL(event.notification.data && event.notification.data.url || './', self.location).href;
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(clientList) {
    for (const client of clientList) {
      if ('focus' in client) {
        return client.focus().then(function(focused) {
          if (focused && 'navigate' in focused && focused.url !== targetUrl) return focused.navigate(targetUrl);
          return focused;
        });
      }
    }
    return clients.openWindow(targetUrl);
  }));
});

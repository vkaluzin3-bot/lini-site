/**
 * LINI push gateway for Google Apps Script.
 * Deploy as a Web App executing as the project owner.
 *
 * Required Script OAuth scopes are listed in appsscript.json.
 * Link this Apps Script project to the same standard Google Cloud project
 * used by Firebase (lini-a1bcf), then grant the executing Google account
 * access to Firestore and Firebase Cloud Messaging.
 */
const LINI_PROJECT_ID = 'lini-a1bcf';
const LINI_API_KEY = 'AIzaSyBSLzmOF85i4tD0QAvrSX-BcqpgCpEb5lE';
const LINI_APP_URL = 'https://vkaluzin3-bot.github.io/lini-site/';

function doGet() {
  return json_({ ok: true, service: 'lini-push-gateway' });
}

// Run once from the Apps Script editor to trigger the owner's OAuth consent.
function authorizeGateway() {
  const token = ScriptApp.getOAuthToken();
  const response = UrlFetchApp.fetch(
    'https://firestore.googleapis.com/v1/projects/' + LINI_PROJECT_ID + '/databases/(default)',
    { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true }
  );
  if (response.getResponseCode() !== 200) {
    throw new Error('Firestore authorization check failed: ' + response.getResponseCode() + ' ' + response.getContentText());
  }
  return 'Authorization successful. Firestore database is reachable.';
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const idToken = String(body.idToken || '');
    const chatId = String(body.chatId || '');
    const messageId = String(body.messageId || '');
    if (!idToken || !chatId || !messageId) throw new Error('missing-parameters');

    // Verify the Firebase user token. Never trust a UID supplied by the browser.
    const auth = UrlFetchApp.fetch(
      'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + LINI_API_KEY,
      {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ idToken: idToken }),
        muteHttpExceptions: true
      }
    );
    if (auth.getResponseCode() !== 200) throw new Error('invalid-firebase-token');
    const authData = JSON.parse(auth.getContentText());
    const senderId = authData.users && authData.users[0] && authData.users[0].localId;
    if (!senderId) throw new Error('invalid-firebase-user');

    const accessToken = ScriptApp.getOAuthToken();
    const message = firestoreGet_('chats/' + chatId + '/messages/' + messageId, accessToken);
    if (!message || message.senderId !== senderId) throw new Error('message-not-owned-by-sender');

    const chat = firestoreGet_('chats/' + chatId, accessToken);
    const participants = Array.isArray(chat && chat.participants) ? chat.participants : [];
    if (!participants.includes(senderId)) throw new Error('sender-not-in-chat');
    const recipientId = participants.find(function(id) { return id !== senderId; });
    if (!recipientId) throw new Error('recipient-not-found');

    const recipient = firestoreGet_('users/' + recipientId, accessToken);
    const security = firestoreGet_('users/' + recipientId + '/private/security', accessToken) || {};
    const tokens = Array.isArray(security.pushTokens)
      ? Array.from(new Set(security.pushTokens.filter(function(t) {
          return typeof t === 'string' && t.length > 20;
        })))
      : [];
    if (!recipient || security.pushEnabled === false || !tokens.length) {
      return json_({ ok: true, sent: 0, reason: 'no-enabled-recipient-token' });
    }

    const activeAt = security.activeChatUpdatedAt instanceof Date
      ? security.activeChatUpdatedAt.getTime()
      : 0;
    const viewingThisChat = security.activeChatId === chatId &&
      activeAt > 0 && Date.now() - activeAt < 120000;
    if (viewingThisChat) {
      return json_({ ok: true, sent: 0, reason: 'recipient-viewing-chat' });
    }

    const sender = firestoreGet_('users/' + senderId, accessToken) || {};
    const title = String(sender.displayName || sender.username || 'Новое сообщение').slice(0, 80);
    const text = message.type === 'image'
      ? 'Отправил(а) фотографию'
      : message.type === 'video_file'
        ? 'Отправил(а) видео'
        : message.type === 'circle'
          ? 'Отправил(а) видеокружок'
          : message.type === 'audio'
            ? 'Отправил(а) голосовое сообщение'
            : String(message.text || 'Новое сообщение').slice(0, 140);

    let sent = 0;
    const failures = [];
    tokens.forEach(function(token) {
      const result = UrlFetchApp.fetch(
        'https://fcm.googleapis.com/v1/projects/' + LINI_PROJECT_ID + '/messages:send',
        {
          method: 'post',
          contentType: 'application/json',
          headers: { Authorization: 'Bearer ' + accessToken },
          payload: JSON.stringify({
            message: {
              token: token,
              notification: { title: title, body: text },
              data: { chatId: chatId, url: LINI_APP_URL + '?openChat=' + encodeURIComponent(chatId) },
              webpush: {
                fcmOptions: { link: LINI_APP_URL + '?openChat=' + encodeURIComponent(chatId) },
                notification: {
                  icon: LINI_APP_URL + 'lini-icon.png',
                  badge: LINI_APP_URL + 'lini-icon.png',
                  tag: 'lini-' + chatId
                }
              }
            }
          }),
          muteHttpExceptions: true
        }
      );
      if (result.getResponseCode() >= 200 && result.getResponseCode() < 300) {
        sent++;
      } else {
        failures.push(result.getContentText().slice(0, 300));
      }
    });
    return json_({ ok: true, sent: sent, failed: failures.length, details: failures });
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function firestoreGet_(documentPath, accessToken) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + LINI_PROJECT_ID +
    '/databases/(default)/documents/' + documentPath.split('/').map(encodeURIComponent).join('/');
  const response = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: { Authorization: 'Bearer ' + accessToken },
    muteHttpExceptions: true
  });
  if (response.getResponseCode() === 404) return null;
  if (response.getResponseCode() !== 200) {
    throw new Error('firestore-read-failed-' + response.getResponseCode() + ': ' + response.getContentText().slice(0, 250));
  }
  const doc = JSON.parse(response.getContentText());
  const out = {};
  Object.keys(doc.fields || {}).forEach(function(key) {
    out[key] = decodeFirestoreValue_(doc.fields[key]);
  });
  return out;
}

function decodeFirestoreValue_(v) {
  if (v.stringValue !== undefined) return v.stringValue;
  if (v.booleanValue !== undefined) return v.booleanValue;
  if (v.integerValue !== undefined) return Number(v.integerValue);
  if (v.doubleValue !== undefined) return Number(v.doubleValue);
  if (v.timestampValue !== undefined) return new Date(v.timestampValue);
  if (v.arrayValue) return (v.arrayValue.values || []).map(decodeFirestoreValue_);
  if (v.mapValue) {
    const out = {};
    Object.keys(v.mapValue.fields || {}).forEach(function(k) {
      out[k] = decodeFirestoreValue_(v.mapValue.fields[k]);
    });
    return out;
  }
  if (v.nullValue !== undefined) return null;
  return null;
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

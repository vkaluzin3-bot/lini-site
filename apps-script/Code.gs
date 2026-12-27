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
    const initialDocs = firestoreGetMany_([
      'chats/' + chatId + '/messages/' + messageId,
      'chats/' + chatId,
      'users/' + senderId
    ], accessToken);
    const message = initialDocs[0];
    const chat = initialDocs[1];
    const sender = initialDocs[2] || {};
    if (!message || message.senderId !== senderId) throw new Error('message-not-owned-by-sender');

    const participants = Array.isArray(chat && chat.participants) ? chat.participants : [];
    if (!participants.includes(senderId)) throw new Error('sender-not-in-chat');
    // Do not replay notifications already processed by the older message-level poller.
    const legacyMarker = firestoreGet_(
      'liniPushNotificationDeliveries/' + pushLegacyDeliveryId_(chatId, messageId),
      accessToken
    );
    if (legacyMarker) return json_({ ok: true, sent: 0, reason: 'legacy-message-already-processed' });
    const recipientIds = participants.filter(function(id) { return id && id !== senderId; });
    if (!recipientIds.length) return json_({ ok: true, sent: 0, reason: 'no-recipient' });

    const senderName = String(sender.displayName || sender.username || 'Новое сообщение').slice(0, 80);
    const isGroup = chat.isGroup === true;
    const title = isGroup ? String(chat.name || 'Группа').slice(0, 80) : senderName;
    const text = message.type === 'image'
      ? 'Отправил(а) фотографию'
      : message.type === 'video_file'
        ? 'Отправил(а) видео'
        : message.type === 'circle'
          ? 'Отправил(а) видеокружок'
          : message.type === 'audio'
            ? 'Отправил(а) голосовое сообщение'
            : String(message.text || 'Новое сообщение').slice(0, 140);
    const bodyText = (isGroup ? senderName + ': ' : '') + text;

    let sent = 0, failed = 0, skipped = 0;
    const securityRecords = firestoreGetMany_(recipientIds.map(function(recipientId) {
      return 'users/' + recipientId + '/private/security';
    }), accessToken);
    recipientIds.forEach(function(recipientId, recipientIndex) {
      const security = securityRecords[recipientIndex];
      if (!security) { skipped++; return; }
      if (security.pushEnabled === false) { skipped++; return; }

      const activeAt = security.activeChatUpdatedAt instanceof Date
        ? security.activeChatUpdatedAt.getTime()
        : 0;
      const viewingThisChat = security.activeChatId === chatId &&
        activeAt > 0 && Date.now() - activeAt < 120000;
      if (viewingThisChat) { skipped++; return; }

      const tokens = Array.isArray(security.pushTokens)
        ? Array.from(new Set(security.pushTokens.filter(function(t) {
            return typeof t === 'string' && t.length > 20;
          })))
        : [];
      if (!tokens.length) { skipped++; return; }

      // The Cloud Function and poller use the same per-recipient SHA-256 marker.
      // Only one sender can hold the short lease for this recipient/message pair.
      if (!claimPushDelivery_(chatId, messageId, recipientId, accessToken)) {
        skipped++;
        return;
      }

      const requests = tokens.map(function(token) {
        return {
          url: 'https://fcm.googleapis.com/v1/projects/' + LINI_PROJECT_ID + '/messages:send',
          method: 'post',
          contentType: 'application/json',
          headers: { Authorization: 'Bearer ' + accessToken },
          payload: JSON.stringify({
            message: {
              token: token,
              notification: { title: title, body: bodyText.slice(0, 140) },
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
        };
      });

      try {
        let responses = UrlFetchApp.fetchAll(requests);
        const firstAttemptHasSuccess = responses.some(function(result) {
          return result.getResponseCode() >= 200 && result.getResponseCode() < 300;
        });
        const firstAttemptHasTransientFailure = responses.some(function(result) {
          const code = result.getResponseCode();
          return code === 429 || code >= 500;
        });
        // A single short retry recovers temporary FCM/API outages without
        // repeating a batch that already delivered to at least one device.
        if (!firstAttemptHasSuccess && firstAttemptHasTransientFailure) {
          Utilities.sleep(700);
          responses = UrlFetchApp.fetchAll(requests);
        }
        let recipientSent = 0;
        const errors = [], invalidTokens = [];
        responses.forEach(function(result, tokenIndex) {
          if (result.getResponseCode() >= 200 && result.getResponseCode() < 300) {
            recipientSent++;
          } else {
            const responseText = result.getContentText();
            errors.push(responseText.slice(0, 250));
            if (result.getResponseCode() === 404 ||
                /UNREGISTERED|registration-token-not-registered|invalid-registration-token/.test(responseText)) {
              invalidTokens.push(tokens[tokenIndex]);
            }
          }
        });
        if (invalidTokens.length) firestoreArrayRemove_(
          'users/' + recipientId + '/private/security',
          'pushTokens',
          invalidTokens,
          accessToken
        );
        if (recipientSent > 0) {
          sent += recipientSent;
          firestorePatchFields_('liniPushNotificationDeliveries/' + pushDeliveryId_(chatId, messageId, recipientId), {
            chatId: { stringValue: chatId },
            messageId: { stringValue: messageId },
            recipientId: { stringValue: recipientId },
            status: { stringValue: 'sent' },
            successCount: { integerValue: String(recipientSent) },
            failureCount: { integerValue: String(errors.length) },
            sentAt: { timestampValue: new Date().toISOString() }
          }, accessToken);
        } else {
          failed += errors.length;
          firestorePatchFields_('liniPushNotificationDeliveries/' + pushDeliveryId_(chatId, messageId, recipientId), {
            chatId: { stringValue: chatId },
            messageId: { stringValue: messageId },
            recipientId: { stringValue: recipientId },
            status: { stringValue: 'failed' },
            failureCount: { integerValue: String(errors.length) },
            lastError: { stringValue: errors.join(' | ').slice(0, 500) },
            failedAt: { timestampValue: new Date().toISOString() }
          }, accessToken);
        }
      } catch (sendError) {
        failed++;
        firestorePatchFields_('liniPushNotificationDeliveries/' + pushDeliveryId_(chatId, messageId, recipientId), {
          chatId: { stringValue: chatId },
          messageId: { stringValue: messageId },
          recipientId: { stringValue: recipientId },
          status: { stringValue: 'failed' },
          lastError: { stringValue: String(sendError && sendError.message || sendError).slice(0, 500) },
          failedAt: { timestampValue: new Date().toISOString() }
        }, accessToken);
      }
    });

    return json_({ ok: true, sent: sent, failed: failed, skipped: skipped });
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function pushLegacyDeliveryId_(chatId, messageId) {
  const raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    chatId + '/' + messageId,
    Utilities.Charset.UTF_8
  );
  return raw.map(function(byte) {
    const value = (byte + 256) % 256;
    return ('0' + value.toString(16)).slice(-2);
  }).join('');
}

function pushDeliveryId_(chatId, messageId, recipientId) {
  const raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    chatId + '/' + messageId + '/' + recipientId,
    Utilities.Charset.UTF_8
  );
  return raw.map(function(byte) {
    const value = (byte + 256) % 256;
    return ('0' + value.toString(16)).slice(-2);
  }).join('');
}

function claimPushDelivery_(chatId, messageId, recipientId, accessToken) {
  const id = pushDeliveryId_(chatId, messageId, recipientId);
  const path = 'liniPushNotificationDeliveries/' + id;
  const existing = firestoreGet_(path, accessToken);
  if (existing && existing.status === 'sent') return false;
  const leaseMs = existing && existing.leaseUntil instanceof Date ? existing.leaseUntil.getTime() : 0;
  if (existing && existing.status === 'sending' && leaseMs > Date.now()) return false;

  const fields = {
    chatId: { stringValue: chatId },
    messageId: { stringValue: messageId },
    recipientId: { stringValue: recipientId },
    status: { stringValue: 'sending' },
    leaseUntil: { timestampValue: new Date(Date.now() + 120000).toISOString() },
    updatedAt: { timestampValue: new Date().toISOString() }
  };
  const precondition = existing && existing._updateTime
    ? '&currentDocument.updateTime=' + encodeURIComponent(existing._updateTime)
    : '&currentDocument.exists=false';
  const url = 'https://firestore.googleapis.com/v1/projects/' + LINI_PROJECT_ID +
    '/databases/(default)/documents/' + path.split('/').map(encodeURIComponent).join('/') + '?' + precondition;
  const response = UrlFetchApp.fetch(url, {
    method: 'patch',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + accessToken },
    payload: JSON.stringify({ fields: fields }),
    muteHttpExceptions: true
  });
  if (response.getResponseCode() >= 200 && response.getResponseCode() < 300) return true;
  const errorText = response.getContentText();
  if (response.getResponseCode() === 409 || errorText.indexOf('FAILED_PRECONDITION') !== -1 || errorText.indexOf('ALREADY_EXISTS') !== -1) return false;
  throw new Error('push-delivery-claim-failed-' + response.getResponseCode() + ': ' + errorText.slice(0, 250));
}

function firestoreArrayRemove_(documentPath, fieldPath, values, accessToken) {
  if (!values || !values.length) return;
  const fullDocumentPath = 'projects/' + LINI_PROJECT_ID +
    '/databases/(default)/documents/' + documentPath.split('/').map(encodeURIComponent).join('/');
  const url = 'https://firestore.googleapis.com/v1/projects/' + LINI_PROJECT_ID +
    '/databases/(default)/documents:commit';
  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + accessToken },
    payload: JSON.stringify({
      writes: [{
        transform: {
          document: fullDocumentPath,
          fieldTransforms: [{
            fieldPath: fieldPath,
            removeAllFromArray: { values: values.map(function(value) { return { stringValue: value }; }) }
          }]
        }
      }]
    }),
    muteHttpExceptions: true
  });
  if (response.getResponseCode() < 200 || response.getResponseCode() >= 300) {
    throw new Error('firestore-token-cleanup-failed-' + response.getResponseCode() + ': ' + response.getContentText().slice(0, 250));
  }
}

function firestorePatchFields_(documentPath, fields, accessToken) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + LINI_PROJECT_ID +
    '/databases/(default)/documents/' + documentPath.split('/').map(encodeURIComponent).join('/');
  const response = UrlFetchApp.fetch(url, {
    method: 'patch',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + accessToken },
    payload: JSON.stringify({ fields: fields }),
    muteHttpExceptions: true
  });
  if (response.getResponseCode() < 200 || response.getResponseCode() >= 300) {
    throw new Error('firestore-write-failed-' + response.getResponseCode() + ': ' + response.getContentText().slice(0, 250));
  }
}

function firestoreGetMany_(documentPaths, accessToken) {
  const requests = documentPaths.map(function(documentPath) {
    const url = 'https://firestore.googleapis.com/v1/projects/' + LINI_PROJECT_ID +
      '/databases/(default)/documents/' + documentPath.split('/').map(encodeURIComponent).join('/');
    return {
      url: url,
      method: 'get',
      headers: { Authorization: 'Bearer ' + accessToken },
      muteHttpExceptions: true
    };
  });
  return UrlFetchApp.fetchAll(requests).map(function(response, index) {
    if (response.getResponseCode() === 404) return null;
    if (response.getResponseCode() !== 200) {
      throw new Error('firestore-read-failed-' + response.getResponseCode() + ': ' + response.getContentText().slice(0, 250));
    }
    const doc = JSON.parse(response.getContentText());
    const out = {};
    Object.keys(doc.fields || {}).forEach(function(key) {
      out[key] = decodeFirestoreValue_(doc.fields[key]);
    });
    if (doc.updateTime) out._updateTime = doc.updateTime;
    return out;
  });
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
  if (doc.updateTime) out._updateTime = doc.updateTime;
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

const admin = require("firebase-admin");
const crypto = require("node:crypto");

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "{}");
if (!serviceAccount.project_id || !serviceAccount.private_key) {
  throw new Error("Missing FIREBASE_SERVICE_ACCOUNT GitHub Actions secret.");
}

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  projectId: "lini-a1bcf"
});

const db = admin.firestore();
const messaging = admin.messaging();
const APP_URL = "https://vkaluzin3-bot.github.io/lini-site/";
const STATE_REF = db.collection("liniSystem").doc("pushPoller");
const PAGE_SIZE = 200;

function markerId(chatId, messageId) {
  return crypto.createHash("sha256").update(chatId + "/" + messageId).digest("hex");
}

async function notifyForMessage(messageDoc) {
  const message = messageDoc.data() || {};
  if (!message.senderId) return;

  const chatRef = messageDoc.ref.parent.parent;
  if (!chatRef) return;
  const chatId = chatRef.id;
  const chatSnap = await chatRef.get();
  if (!chatSnap.exists) return;

  const participants = chatSnap.get("participants") || [];
  const recipientId = participants.find((id) => id !== message.senderId);
  if (!recipientId) return;

  const markerRef = db.collection("liniPushNotificationDeliveries").doc(markerId(chatId, messageDoc.id));
  const markerSnap = await markerRef.get();
  if (markerSnap.exists) return;

  const recipientRef = db.collection("users").doc(recipientId);
  const [recipientSnap, senderSnap] = await Promise.all([
    recipientRef.get(),
    db.collection("users").doc(message.senderId).get()
  ]);
  if (!recipientSnap.exists) return;

  const recipient = recipientSnap.data() || {};
  const tokens = Array.isArray(recipient.pushTokens)
    ? [...new Set(recipient.pushTokens.filter((t) => typeof t === "string" && t.length > 20))]
    : [];

  if (recipient.pushEnabled === false || tokens.length === 0) {
    await markerRef.set({
      chatId,
      messageId: messageDoc.id,
      status: recipient.pushEnabled === false ? "disabled" : "no-token",
      processedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    return;
  }

  const sender = senderSnap.exists ? senderSnap.data() || {} : {};
  const senderName = String(sender.displayName || sender.username || "Новое сообщение").slice(0, 80);
  const body = message.type === "image"
    ? "Отправил(а) фотографию"
    : String(message.text || "Новое сообщение").slice(0, 140);

  const response = await messaging.sendEachForMulticast({
    tokens,
    notification: { title: senderName, body },
    data: { chatId, url: APP_URL + '?openChat=' + encodeURIComponent(chatId) },
    webpush: {
      fcmOptions: { link: APP_URL + '?openChat=' + encodeURIComponent(chatId) },
      notification: {
        icon: APP_URL + "lini-icon.png",
        badge: APP_URL + "lini-icon.png",
        tag: "lini-" + chatId
      }
    }
  });

  const invalidTokens = [];
  response.responses.forEach((result, index) => {
    if (!result.success) {
      const code = result.error && result.error.code;
      if (
        code === "messaging/registration-token-not-registered" ||
        code === "messaging/invalid-registration-token"
      ) invalidTokens.push(tokens[index]);
    }
  });

  if (invalidTokens.length) {
    await recipientRef.update({
      pushTokens: admin.firestore.FieldValue.arrayRemove(...invalidTokens)
    });
  }

  if (response.successCount > 0) {
    await markerRef.set({
      chatId,
      messageId: messageDoc.id,
      status: "sent",
      successCount: response.successCount,
      failureCount: response.failureCount,
      processedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    console.log("Push sent", { chatId, messageId: messageDoc.id, successCount: response.successCount });
    return;
  }

  if (response.failureCount > 0 && invalidTokens.length === response.failureCount) {
    await markerRef.set({
      chatId,
      messageId: messageDoc.id,
      status: "invalid-token",
      processedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    return;
  }

  throw new Error("FCM did not accept the notification for " + chatId + "/" + messageDoc.id);
}

async function main() {
  const now = admin.firestore.Timestamp.now();
  const stateSnap = await STATE_REF.get();

  // First run establishes a starting point and deliberately avoids sending
  // notifications for old messages already in the chat history.
  if (!stateSnap.exists || !stateSnap.get("lastPollAt")) {
    await STATE_REF.set({
      lastPollAt: now,
      initializedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    console.log("Push poller initialized. Existing chat history will not trigger notifications.");
    return;
  }

  const previous = stateSnap.get("lastPollAt");
  const overlapCutoff = admin.firestore.Timestamp.fromMillis(previous.toMillis() - 10 * 60 * 1000);
  let pageQuery = db.collectionGroup("messages")
    .where("createdAt", ">", overlapCutoff)
    .orderBy("createdAt", "asc")
    .limit(PAGE_SIZE);
  let processed = 0;

  while (true) {
    const page = await pageQuery.get();
    if (page.empty) break;

    for (const messageDoc of page.docs) {
      await notifyForMessage(messageDoc);
      processed++;
    }

    if (page.size < PAGE_SIZE) break;
    pageQuery = pageQuery.startAfter(page.docs[page.docs.length - 1]);
  }

  await STATE_REF.set({
    lastPollAt: now,
    lastSuccessfulPollAt: admin.firestore.FieldValue.serverTimestamp()
  }, { merge: true });

  console.log("Push poll completed", { processed });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

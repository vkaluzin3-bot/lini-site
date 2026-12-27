const { onDocumentCreated, onDocumentWritten } = require("firebase-functions/v2/firestore");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onUserDeleted } = require("firebase-functions/v2/identity");
const { logger } = require("firebase-functions");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const crypto = require("node:crypto");

initializeApp();

const APP_URL = "https://vkaluzin3-bot.github.io/lini-site/";

// Keep the public directory synchronized independently of the browser session.
function toPublicProfile(uid, data) {
  const source = data || {};
  const username = typeof source.username === "string" ? source.username.trim() : "";
  const usernameLower = typeof source.usernameLower === "string" && source.usernameLower.trim()
    ? source.usernameLower.trim().toLowerCase()
    : username.toLowerCase();
  const profile = { uid, updatedAt: FieldValue.serverTimestamp() };
  for (const key of [
    "displayName", "username", "avatarUrl", "avatarKey", "role",
    "mirrorFeaturedReward", "mirrorUnlockedAwards", "privacy", "createdAt"
  ]) {
    if (source[key] !== undefined && source[key] !== null) profile[key] = source[key];
  }
  if (usernameLower) profile.usernameLower = usernameLower;
  return profile;
}

exports.syncPublicProfile = onDocumentWritten(
  { document: "users/{userId}", region: "us-central1" },
  async (event) => {
    const after = event.data && event.data.after;
    const db = getFirestore();
    const ref = db.collection("publicProfiles").doc(event.params.userId);
    if (!after || !after.exists) {
      await ref.delete().catch((error) => {
        if (error.code !== 5) throw error;
      });
      return;
    }
    const source = after.data() || {};
    const privacy = source.privacy || {};
    if (privacy.profileVisibility === "nobody") {
      await ref.delete();
      return;
    }
    await ref.set(toPublicProfile(event.params.userId, source), { merge: true });
  }
);

// One-time, creator-only backfill for accounts created before publicProfiles existed.
exports.backfillPublicProfiles = onCall(
  { region: "us-central1", timeoutSeconds: 300, memory: "512MiB" },
  async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Требуется вход в LINI.");
    const db = getFirestore();
    const caller = await db.collection("users").doc(request.auth.uid).get();
    if (!caller.exists || caller.get("role") !== "creator") {
      throw new HttpsError("permission-denied", "Только создатель LINI может обновить каталог.");
    }

    // Walk the collection in bounded pages. Never load the whole user base into memory.
    let cursor = null;
    let scanned = 0;
    let synced = 0;
    let hidden = 0;
    while (true) {
      let query = db.collection("users").orderBy("__name__").limit(400);
      if (cursor) query = query.startAfter(cursor);
      const page = await query.get();
      if (page.empty) break;

      const batch = db.batch();
      for (const userDoc of page.docs) {
        scanned++;
        const source = userDoc.data() || {};
        const ref = db.collection("publicProfiles").doc(userDoc.id);
        if ((source.privacy || {}).profileVisibility === "nobody") {
          batch.delete(ref);
          hidden++;
          continue;
        }
        batch.set(ref, toPublicProfile(userDoc.id, source), { merge: true });
        synced++;
      }
      await batch.commit();
      cursor = page.docs[page.docs.length - 1];
      if (page.size < 400) break;
    }
    return { scanned, synced, hidden };
  }
);

exports.cleanupDeletedAuthProfile = onUserDeleted(
  { region: "us-central1" },
  async (event) => {
    const uid = event.data && event.data.uid;
    if (!uid) return;
    await getFirestore().collection("publicProfiles").doc(uid).delete();
    logger.info("Public profile removed after Auth account deletion", { uid });
  }
);


exports.notifyNewChatMessage = onDocumentCreated(
  {
    document: "chats/{chatId}/messages/{messageId}",
    region: "us-central1",
    retry: true
  },
  async (event) => {
    const message = event.data && event.data.data();
    if (!message || !message.senderId) return;

    const db = getFirestore();
    const chatRef = db.collection("chats").doc(event.params.chatId);
    // Fetch chat metadata and the legacy idempotency marker together.
    const legacyDeliveryId = crypto.createHash("sha256")
      .update(event.params.chatId + "/" + event.params.messageId)
      .digest("hex");
    const [chatSnap, legacyDelivery] = await Promise.all([
      chatRef.get(),
      db.collection("liniPushNotificationDeliveries").doc(legacyDeliveryId).get()
    ]);
    if (!chatSnap.exists || legacyDelivery.exists) return;

    const participants = chatSnap.get("participants") || [];
    const recipientIds = participants.filter((id) => id && id !== message.senderId);
    if (!recipientIds.length) return;
    // Read sender profile and recipient push settings in one parallel round trip.
    // The recipient's public user document is not needed to deliver a push.
    const [senderSnap, securitySnaps] = await Promise.all([
      db.collection("users").doc(message.senderId).get(),
      Promise.all(recipientIds.map((id) => db.collection("users").doc(id).collection("private").doc("security").get()))
    ]);
    const sender = senderSnap.exists ? senderSnap.data() || {} : {};
    const senderName = sender.displayName || sender.username || "Новое сообщение";
    const isGroup = chatSnap.get("isGroup") === true;
    const title = isGroup ? (chatSnap.get("name") || "Группа") : senderName;
    const messageBody = message.type === "image"
      ? "Отправил(а) фотографию"
      : message.type === "video_file"
        ? "Отправил(а) видео"
        : message.type === "circle"
          ? "Отправил(а) видеокружок"
          : message.type === "audio"
            ? "Отправил(а) голосовое сообщение"
            : String(message.text || "Новое сообщение").slice(0, 120);
    const body = ((isGroup ? senderName + ": " : "") + messageBody).slice(0, 140);
    await Promise.all(securitySnaps.map(async (securitySnap, index) => {
      const recipientId = recipientIds[index], recipientRef = db.collection("users").doc(recipientId);
      if (!securitySnap.exists) return;
      const security = securitySnap.data() || {};
      if (security.pushEnabled === false) {
        logger.info("Recipient push skipped", { recipientId, reason: "push-disabled" });
        return;
      }
      const activeAt = security.activeChatUpdatedAt && typeof security.activeChatUpdatedAt.toMillis === "function"
        ? security.activeChatUpdatedAt.toMillis()
        : 0;
      const viewingThisChat = security.activeChatId === event.params.chatId &&
        activeAt > 0 && Date.now() - activeAt < 120000;
      if (viewingThisChat) {
        logger.info("Recipient push skipped", { recipientId, reason: "viewing-chat" });
        return;
      }
      const tokens = Array.isArray(security.pushTokens) ? [...new Set(security.pushTokens.filter((token) => typeof token === "string" && token.length > 20))] : [];
      if (!tokens.length) { logger.info("Recipient has no registered push tokens", { recipientId, pushEnabled: security.pushEnabled }); return; }
      logger.info("Push delivery starting", { recipientId, chatId: event.params.chatId, messageId: event.params.messageId, tokenCount: tokens.length });

      // Cloud Functions retries are at-least-once. A per-recipient lease prevents
      // overlapping invocations and suppresses duplicate sends after successful delivery.
      const deliveryId = crypto.createHash("sha256")
        .update(event.params.chatId + "/" + event.params.messageId + "/" + recipientId)
        .digest("hex");
      const deliveryRef = db.collection("liniPushNotificationDeliveries").doc(deliveryId);
      const now = Date.now();
      const claimState = await db.runTransaction(async (tx) => {
        const snap = await tx.get(deliveryRef);
        const data = snap.exists ? snap.data() || {} : {};
        if (data.status === "sent") return "sent";
        const leaseUntil = data.leaseUntil && typeof data.leaseUntil.toMillis === "function"
          ? data.leaseUntil.toMillis()
          : 0;
        if (data.status === "sending" && leaseUntil > now) return "busy";
        tx.set(deliveryRef, {
          chatId: event.params.chatId,
          messageId: event.params.messageId,
          recipientId,
          status: "sending",
          leaseUntil: new Date(now + 2 * 60 * 1000),
          updatedAt: FieldValue.serverTimestamp()
        }, { merge: true });
        return "claimed";
      });
      if (claimState === "sent") return;
      // Do not acknowledge an overlapping invocation while another sender holds
      // the lease. Retrying lets this event recover if that sender crashes.
      if (claimState === "busy") throw new Error("Push delivery is already in progress for " + recipientId);

      try {
        const response = await getMessaging().sendEachForMulticast({
          tokens, notification: { title: String(title).slice(0, 80), body },
          data: { chatId: event.params.chatId, url: APP_URL + "?openChat=" + encodeURIComponent(event.params.chatId) },
          webpush: { fcmOptions: { link: APP_URL + "?openChat=" + encodeURIComponent(event.params.chatId) },
            notification: { icon: APP_URL + "lini-icon.png", badge: APP_URL + "lini-icon.png", tag: "lini-" + event.params.chatId } }
        });
        const invalidTokens = [];
        const failureCodes = [];
        response.responses.forEach((result, tokenIndex) => {
          if (!result.success) {
            const code = result.error && result.error.code || "unknown";
            failureCodes.push(code);
            logger.warn("Push delivery failed", { recipientId, code });
            if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") invalidTokens.push(tokens[tokenIndex]);
          }
        });
        if (invalidTokens.length) await recipientRef.collection("private").doc("security").update({ pushTokens: FieldValue.arrayRemove(...invalidTokens) });
        if (response.successCount > 0) {
          await deliveryRef.set({
            status: "sent",
            successCount: response.successCount,
            failureCount: response.failureCount,
            failureCodes,
            sentAt: FieldValue.serverTimestamp(),
            leaseUntil: FieldValue.delete()
          }, { merge: true });
        } else {
          const permanentCodes = new Set([
            "messaging/registration-token-not-registered",
            "messaging/invalid-registration-token",
            "messaging/invalid-argument",
            "messaging/invalid-recipient",
            "messaging/sender-id-mismatch",
            "messaging/mismatched-credential"
          ]);
          const permanentFailure = failureCodes.length > 0 && failureCodes.every((code) => permanentCodes.has(code));
          await deliveryRef.set({
            status: permanentFailure ? "permanent-failure" : "failed",
            failureCount: response.failureCount,
            failureCodes,
            lastError: "FCM rejected all recipient tokens",
            failedAt: FieldValue.serverTimestamp(),
            leaseUntil: FieldValue.delete()
          }, { merge: true });
          if (permanentFailure) {
            logger.error("Push delivery permanently rejected", { recipientId, failureCodes });
            return;
          }
          throw new Error("FCM temporarily rejected every token for recipient " + recipientId);
        }
        logger.info("Push send completed", { recipientId, successCount: response.successCount, failureCount: response.failureCount });
      } catch (error) {
        await deliveryRef.set({
          status: "failed",
          lastError: String(error && error.message || error).slice(0, 300),
          failedAt: FieldValue.serverTimestamp(),
          leaseUntil: FieldValue.delete()
        }, { merge: true }).catch((markerError) => logger.error("Could not update push delivery marker", markerError));
        throw error;
      }
    }));
  }
);

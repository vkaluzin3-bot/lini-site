const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { logger } = require("firebase-functions");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const crypto = require("node:crypto");

initializeApp();

const APP_URL = "https://vkaluzin3-bot.github.io/lini-site/";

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
    const chatSnap = await chatRef.get();
    if (!chatSnap.exists) return;

    // Older poller releases stored one message-level marker. Honor it while
    // migrating to per-recipient markers so already-sent messages are not replayed.
    const legacyDeliveryId = crypto.createHash("sha256")
      .update(event.params.chatId + "/" + event.params.messageId)
      .digest("hex");
    const legacyDelivery = await db.collection("liniPushNotificationDeliveries").doc(legacyDeliveryId).get();
    if (legacyDelivery.exists) return;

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

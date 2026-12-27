const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { logger } = require("firebase-functions");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();

const APP_URL = "https://vkaluzin3-bot.github.io/lini-site/";

exports.notifyNewChatMessage = onDocumentCreated(
  {
    document: "chats/{chatId}/messages/{messageId}",
    region: "us-central1",
    retry: false
  },
  async (event) => {
    const message = event.data && event.data.data();
    if (!message || !message.senderId) return;

    const db = getFirestore();
    const chatRef = db.collection("chats").doc(event.params.chatId);
    const chatSnap = await chatRef.get();
    if (!chatSnap.exists) return;

    const participants = chatSnap.get("participants") || [];
    const recipientIds = participants.filter((id) => id && id !== message.senderId);
    if (!recipientIds.length) return;
    const [recipientSnaps, senderSnap] = await Promise.all([
      Promise.all(recipientIds.map((id) => db.collection("users").doc(id).get())),
      db.collection("users").doc(message.senderId).get()
    ]);
    const securitySnaps = await Promise.all(recipientIds.map((id) => db.collection("users").doc(id).collection("private").doc("security").get()));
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
    await Promise.all(recipientSnaps.map(async (recipientSnap, index) => {
      if (!recipientSnap.exists) return;
      const recipientId = recipientIds[index], recipientRef = db.collection("users").doc(recipientId);
      const recipient = recipientSnap.data() || {};
      const security = securitySnaps[index].exists ? securitySnaps[index].data() || {} : {};
      if (security.pushEnabled === false) return;
      const activeAt = security.activeChatUpdatedAt && typeof recipient.activeChatUpdatedAt.toMillis === "function"
        ? recipient.activeChatUpdatedAt.toMillis()
        : 0;
      const viewingThisChat = security.activeChatId === event.params.chatId &&
        activeAt > 0 && Date.now() - activeAt < 120000;
      if (viewingThisChat) return;
      const tokens = Array.isArray(security.pushTokens) ? [...new Set(recipient.pushTokens.filter((token) => typeof token === "string" && token.length > 20))] : [];
      if (!tokens.length) { logger.info("Recipient has no registered push tokens", { recipientId, pushEnabled: recipient.pushEnabled }); return; }
      const response = await getMessaging().sendEachForMulticast({
        tokens, notification: { title: String(title).slice(0, 80), body },
        data: { chatId: event.params.chatId, url: APP_URL + "?openChat=" + encodeURIComponent(event.params.chatId) },
        webpush: { fcmOptions: { link: APP_URL + "?openChat=" + encodeURIComponent(event.params.chatId) },
          notification: { icon: APP_URL + "lini-icon.png", badge: APP_URL + "lini-icon.png", tag: "lini-" + event.params.chatId } }
      });
      const invalidTokens = [];
      response.responses.forEach((result, tokenIndex) => {
        if (!result.success) {
          const code = result.error && result.error.code;
          logger.warn("Push delivery failed", { recipientId, code });
          if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") invalidTokens.push(tokens[tokenIndex]);
        }
      });
      if (invalidTokens.length) await recipientRef.collection("private").doc("security").update({ pushTokens: FieldValue.arrayRemove(...invalidTokens) });
      logger.info("Push send completed", { recipientId, successCount: response.successCount, failureCount: response.failureCount });
    }));
  }
);

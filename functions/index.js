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
    const recipientId = participants.find((id) => id !== message.senderId);
    if (!recipientId) return;

    const recipientRef = db.collection("users").doc(recipientId);
    const [recipientSnap, senderSnap] = await Promise.all([
      recipientRef.get(),
      db.collection("users").doc(message.senderId).get()
    ]);

    if (!recipientSnap.exists) return;
    const recipient = recipientSnap.data() || {};
    if (recipient.pushEnabled === false) return;

    const tokens = Array.isArray(recipient.pushTokens)
      ? [...new Set(recipient.pushTokens.filter((token) => typeof token === "string" && token.length > 20))]
      : [];
    if (!tokens.length) {
      logger.info("Recipient has no registered push tokens", { recipientId });
      return;
    }

    const sender = senderSnap.exists ? senderSnap.data() || {} : {};
    const senderName = sender.displayName || sender.username || "Новое сообщение";
    const body = message.type === "image"
      ? "Отправил(а) фотографию"
      : String(message.text || "Новое сообщение").slice(0, 140);

    const response = await getMessaging().sendEachForMulticast({
      tokens,
      notification: {
        title: senderName,
        body
      },
      data: {
        chatId: event.params.chatId,
        url: APP_URL + '?openChat=' + encodeURIComponent(event.params.chatId)
      },
      webpush: {
        fcmOptions: { link: APP_URL + '?openChat=' + encodeURIComponent(event.params.chatId) },
        notification: {
          icon: APP_URL + "lini-icon.png",
          badge: APP_URL + "lini-icon.png",
          tag: "lini-" + event.params.chatId
        }
      }
    });

    const invalidTokens = [];
    response.responses.forEach((result, index) => {
      if (!result.success) {
        const code = result.error && result.error.code;
        logger.warn("Push delivery failed", { recipientId, code });
        if (
          code === "messaging/registration-token-not-registered" ||
          code === "messaging/invalid-registration-token"
        ) invalidTokens.push(tokens[index]);
      }
    });

    if (invalidTokens.length) {
      await recipientRef.update({
        pushTokens: FieldValue.arrayRemove(...invalidTokens)
      });
    }

    logger.info("Push send completed", {
      recipientId,
      successCount: response.successCount,
      failureCount: response.failureCount
    });
  }
);

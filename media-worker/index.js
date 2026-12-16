const PROJECT_ID = "lini-a1bcf";
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_ORIGINS = new Set([
  "https://vkaluzin3-bot.github.io",
  "https://wispy-bar-cda3.pages.dev"
]);

function cors(origin) {
  const allowed = ALLOWED_ORIGINS.has(origin) ? origin : "https://vkaluzin3-bot.github.io";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cors(origin) }
  });
}
function base64UrlToBytes(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
let jwksCache;
let jwksExpiry = 0;
async function getJwks() {
  if (jwksCache && Date.now() < jwksExpiry) return jwksCache;
  const response = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
  if (!response.ok) throw new Error("Не удалось получить ключи Firebase.");
  jwksCache = await response.json();
  jwksExpiry = Date.now() + 60 * 60 * 1000;
  return jwksCache;
}
async function verifyFirebaseToken(request) {
  const header = request.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new Error("Требуется вход в LINI.");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Недействительный токен.");
  const headerData = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[0])));
  const claims = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[1])));
  if (headerData.alg !== "RS256" || !headerData.kid) throw new Error("Недействительный токен.");
  const now = Math.floor(Date.now() / 1000);
  if (claims.aud !== PROJECT_ID || claims.iss !== "https://securetoken.google.com/" + PROJECT_ID ||
      !claims.sub || claims.exp <= now || claims.iat > now + 60) {
    throw new Error("Сессия устарела. Войди в LINI заново.");
  }
  const jwks = await getJwks();
  const jwk = jwks.keys.find(k => k.kid === headerData.kid);
  if (!jwk) throw new Error("Ключ проверки Firebase не найден.");
  const key = await crypto.subtle.importKey("jwk", jwk, {
    name: "RSASSA-PKCS1-v1_5", hash: "SHA-256"
  }, false, ["verify"]);
  const signature = base64UrlToBytes(parts[2]);
  const data = new TextEncoder().encode(parts[0] + "." + parts[1]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, data);
  if (!valid) throw new Error("Не удалось подтвердить сессию.");
  return { uid: claims.sub, token };
}
async function canReadChat(chatId, token) {
  const url = "https://firestore.googleapis.com/v1/projects/" + PROJECT_ID +
    "/databases/(default)/documents/chats/" + encodeURIComponent(chatId);
  const response = await fetch(url, { headers: { Authorization: "Bearer " + token } });
  return response.ok;
}
function safeKey(key) {
  return typeof key === "string" && key.length < 500 &&
    !key.startsWith("/") && !key.split("/").some(part => part === ".." || !part);
}
async function authorizeMediaKey(key, user) {
  const parts = key.split("/");
  if (parts[0] === "avatars" && parts.length === 3) return true;
  if (parts[0] === "chats" && parts.length >= 4) {
    return await canReadChat(parts[1], user.token);
  }
  return false;
}
function extension(type) {
  return ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" })[type] || null;
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors(origin) });
    }
    try {
      const user = await verifyFirebaseToken(request);
      const url = new URL(request.url);
      if (request.method === "POST" && url.pathname === "/upload") {
        const form = await request.formData();
        const file = form.get("file");
        const kind = form.get("kind");
        if (!(file instanceof File)) return json({ error: "Файл не выбран." }, 400, origin);
        const ext = extension(file.type);
        if (!ext) return json({ error: "Поддерживаются JPG, PNG, WebP и GIF." }, 415, origin);
        const isAvatar = kind === "avatar";
        if (!isAvatar && kind !== "photo") return json({ error: "Неизвестный тип загрузки." }, 400, origin);
        const limit = isAvatar ? MAX_AVATAR_BYTES : MAX_PHOTO_BYTES;
        if (file.size < 1 || file.size > limit) return json({ error: isAvatar ? "Аватар должен быть меньше 2 МБ." : "Фото должно быть меньше 8 МБ." }, 413, origin);
        let key;
        if (isAvatar) {
          key = "avatars/" + user.uid + "/" + crypto.randomUUID() + "." + ext;
        } else {
          const chatId = String(form.get("chatId") || "");
          if (!/^[A-Za-z0-9_-]{1,160}$/.test(chatId) || !(await canReadChat(chatId, user.token))) {
            return json({ error: "Нет доступа к этому диалогу." }, 403, origin);
          }
          key = "chats/" + chatId + "/" + user.uid + "/" + crypto.randomUUID() + "." + ext;
        }
        await env.LINI_MEDIA.put(key, file.stream(), {
          httpMetadata: { contentType: file.type, cacheControl: "public, max-age=31536000, immutable" },
          customMetadata: { owner: user.uid, kind: isAvatar ? "avatar" : "photo" }
        });
        return json({ key }, 200, origin);
      }
      if (request.method === "GET" && url.pathname.startsWith("/media/")) {
        const key = decodeURIComponent(url.pathname.slice(7));
        if (!safeKey(key) || !(await authorizeMediaKey(key, user))) return json({ error: "Файл не найден или нет доступа." }, 404, origin);
        const object = await env.LINI_MEDIA.get(key);
        if (!object) return json({ error: "Файл не найден." }, 404, origin);
        const headers = new Headers(cors(origin));
        object.writeHttpMetadata(headers);
        headers.set("ETag", object.httpEtag);
        headers.set("Cache-Control", "private, max-age=300");
        return new Response(object.body, { headers });
      }
      return json({ error: "Маршрут не найден." }, 404, origin);
    } catch (error) {
      return json({ error: error && error.message ? error.message : "Ошибка сервера." }, 401, origin);
    }
  }
};

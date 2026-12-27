const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getFirestore, FieldPath, FieldValue } = require("firebase-admin/firestore");

initializeApp({ credential: applicationDefault(), projectId: "lini-a1bcf" });
const db = getFirestore();

function cleanString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function toPublicProfile(uid, source) {
  const data = source || {};
  const privacy = data.privacy || {};
  const rawUsername = cleanString(data.username);
  const validUsername = /^[a-zA-Zа-яА-ЯёЁ0-9_]{3,20}$/.test(rawUsername);
  const username = validUsername
    ? rawUsername
    : "user_" + uid.replace(/[^a-z0-9]/gi, "").slice(0, 10).toLowerCase();
  const displayName = cleanString(data.displayName || data.name) || "Пользователь";
  const avatarField = ["avatarUrl", "avatarKey", "photoURL", "photoUrl", "photo"].find((key) => cleanString(data[key]));
  const avatarUrl = avatarField ? cleanString(data[avatarField]) : "";
  const profile = {
    uid,
    displayName,
    username,
    usernameLower: username.toLowerCase(),
    privacy: {},
    updatedAt: FieldValue.serverTimestamp()
  };

  for (const key of ["addToGroups", "sendMessages", "onlineStatus", "lastSeen", "profilePhoto", "profileVisibility"]) {
    if (typeof privacy[key] === "string") profile.privacy[key] = privacy[key];
  }
  if (avatarUrl) profile.avatarUrl = avatarUrl;

  for (const key of ["avatarKey", "role", "mirrorFeaturedReward", "mirrorUnlockedAwards", "createdAt"]) {
    if (data[key] !== undefined && data[key] !== null) profile[key] = data[key];
  }
  return { profile, fixedUsername: !validUsername, missingAvatar: !avatarUrl, avatarField: avatarField || null, fallbackName: !cleanString(data.displayName || data.name) };
}

async function main() {
  let cursor = null;
  let scanned = 0;
  let synced = 0;
  let hidden = 0;
  let fixedUsernames = 0;
  let missingAvatars = 0;
  let fallbackNames = 0;
  const diagnostics = [];

  while (true) {
    let query = db.collection("users").orderBy(FieldPath.documentId()).limit(400);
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
        diagnostics.push({ uidSuffix: userDoc.id.slice(-6), status: "hidden_by_privacy" });
        continue;
      }
      const result = toPublicProfile(userDoc.id, source);
      batch.set(ref, result.profile, { merge: true });
      synced++;
      if (result.fixedUsername) fixedUsernames++;
      if (result.missingAvatar) missingAvatars++;
      if (result.fallbackName) fallbackNames++;
      diagnostics.push({ uidSuffix: userDoc.id.slice(-6), status: "synced", usernameGenerated: result.fixedUsername, avatarSource: result.avatarField, missingAvatar: result.missingAvatar, fallbackName: result.fallbackName });
    }
    await batch.commit();
    cursor = page.docs[page.docs.length - 1];
    if (page.size < 400) break;
  }

  const [usersCount, profilesCount] = await Promise.all([
    db.collection("users").count().get(),
    db.collection("publicProfiles").count().get()
  ]);
  const summary = {
    scanned,
    synced,
    hidden,
    fixedUsernames,
    missingAvatars,
    fallbackNames,
    usersTotal: usersCount.data().count,
    publicProfilesTotal: profilesCount.data().count,
    diagnostics
  };
  console.log("PUBLIC_PROFILE_BACKFILL_SUMMARY=" + JSON.stringify(summary));
  if (summary.usersTotal < summary.synced) throw new Error("Backfill count invariant failed.");
}

main().catch((error) => {
  console.error("Public profile backfill failed:", error && error.stack ? error.stack : error);
  process.exitCode = 1;
});

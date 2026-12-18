# LINI Google Apps Script push gateway

This gateway sends an FCM Web Push immediately after Lini successfully writes a message. It does not poll Firestore and does not use Cloud Functions.

## Files
- `Code.gs`: verifies the Firebase ID token, reads the saved message/chat/user documents, then sends FCM HTTP v1.
- `appsscript.json`: requests only external-request, Firestore read, and FCM-send OAuth scopes.

## Setup

1. Open [Google Apps Script](https://script.google.com/home/start) and create a **New project**.
2. In the editor, replace the contents of `Code.gs` with the contents of this repository's `apps-script/Code.gs`. In Project Settings, enable **Show "appsscript.json" manifest file in editor**, then replace its contents with `apps-script/appsscript.json`.
3. In Project Settings → Google Cloud Platform (GCP) Project → **Change project**, enter project number **332555890216** (the Firebase project's messaging sender ID / project number) and save. This connects the script to the Lini Firebase project.
4. In Google Cloud Console for project `lini-a1bcf`, ensure **Cloud Firestore API** and **Firebase Cloud Messaging API** are enabled. The Google account that owns/runs the Apps Script must have permission to read Firestore and the **Firebase Cloud Messaging API Admin** role (or a broader existing Owner/Editor role).
5. In Apps Script, select `authorizeGateway` in the function list and click **Run** once. Approve the requested Google permissions. The function checks that the script can reach the Firestore database. This authorizes the script owner's Google account, not Lini users.
6. Click **Deploy → New deployment → Web app**. Set **Execute as: Me** and **Who has access: Anyone**, then deploy. Copy the URL ending in `/exec`.
7. Send that `/exec` URL back to the Lini maintainer so it can be added to `window.LINI_PUSH_GATEWAY_URL` in `index.html`. Until this URL is configured, Lini will not call the gateway.

## Security notes
- The browser sends a Firebase ID token, chat ID, and message ID only.
- The script verifies the ID token with Firebase Authentication, then independently loads the message and chat from Firestore. It checks that the authenticated user is the actual message sender and a participant in that chat. The browser cannot choose an arbitrary recipient or FCM token.
- No service-account private key is stored in this repository or in the browser.
- The web app must execute as the script owner. Do not send the OAuth access token to the browser.
- Keep the deployment URL private enough to reduce abuse. The Firebase ID token and Firestore ownership checks are still required for every send.

## Expected behavior
The gateway is invoked after the message batch commits successfully. It handles text and photo messages. Apps Script is an HTTP relay called by Lini, not a Firestore event trigger; if a message is created by another client that does not call the gateway, it will not trigger a push.

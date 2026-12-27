# Publish the updated LINI push gateway

The repository copy of `apps-script/Code.gs` now uses the same per-recipient delivery marker as the Firebase Cloud Function. This prevents the Apps Script gateway and Cloud Function from sending the same message twice, even if they start at nearly the same time.

GitHub Pages does not publish Apps Script files. To activate this change:

1. Open the existing LINI Google Apps Script project that owns the current web-app URL.
2. Open `Code.gs` in the repository and copy its complete contents into the Apps Script editor, replacing the old file.
3. Save the project.
4. Open **Deploy → Manage deployments**.
5. Edit the existing Web App deployment, select **New version**, and deploy it. Keep the existing Web App URL and access settings.
6. If Google asks for authorization, run `authorizeGateway` once from the Apps Script editor and approve the requested Firestore/FCM access.

Do not create a new Web App deployment URL unless the frontend gateway URL is also updated.

The new gateway sends to every other participant in a group chat, sends to registered devices in parallel, and shares idempotency markers with the Firebase Cloud Function and push poller.

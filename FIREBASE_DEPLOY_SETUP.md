# Firebase backend deployment

## Current free deployment mode

The repository workflow deploys Firestore Rules only. Cloud Functions are intentionally not deployed because Google Cloud requires a billing account to enable Artifact Registry for this project.

The Firebase service-account key is stored in the GitHub Actions repository secret `FIREBASE_SERVICE_ACCOUNT`. It is used by GitHub Actions to publish Firestore Rules. Do not put the JSON key in a repository file, issue, commit, or chat message.

Workflow:
- validates the Cloud Functions source syntax;
- deploys `firestore.rules`;
- skips Cloud Functions deployment, so no Artifact Registry or billing activation is requested.

## Features without Cloud Functions

- Push notifications are sent through the existing Google Apps Script gateway after the client successfully writes a message. The gateway validates the Firebase ID token, verifies chat membership and message ownership, then sends FCM notifications and records per-recipient delivery markers.
- Public profile documents are synchronized by each signed-in user's client from that user's own profile document. The client writes only the allowlisted public fields, and Firestore Rules restrict writes to the profile owner.
- Existing public profile documents remain available. A user who signs in and loads their profile refreshes their own public profile document.

## Known limitations

- There is no server-side trigger for profile synchronization when a user changes profile data while never opening LINI. The change is synchronized on that user's next sign-in/session.
- There is no Auth deletion trigger to automatically remove a public profile after account deletion. Account deletion must include an explicit cleanup flow before it is offered.
- Push delivery depends on the client reaching the Apps Script gateway after the message is persisted. It is not a server-side Firestore create trigger, so a client closing immediately after sending may delay or miss the notification.
- The one-time privileged backfill of every user's public profile is unavailable without a trusted backend. Do not try to read the entire `users` collection from the browser; Firestore Rules intentionally prevent that.

## Re-enable Cloud Functions later

If a billing account is intentionally connected and Artifact Registry is enabled, the workflow can be changed to deploy the Functions source in `functions/`. Do not enable billing merely to make the workflow green. Review expected charges and budgets first.

# Firebase backend deployment

The repository now has a GitHub Actions workflow that validates and deploys Firestore Rules and Cloud Functions.

Automatic deployment is currently blocked because the repository secret `FIREBASE_SERVICE_ACCOUNT` is not configured. The workflow now fails visibly instead of reporting a false success when nothing was deployed.

## Enable automatic backend deployment

1. Open the repository on GitHub: https://github.com/vkaluzin3-bot/lini-site
2. Open **Settings → Secrets and variables → Actions**.
3. Choose **New repository secret**.
4. Set the name to exactly `FIREBASE_SERVICE_ACCOUNT`.
5. Paste the complete JSON key of a Google Cloud service account for Firebase project `lini-a1bcf`.
6. The service account needs permission to deploy Firebase Cloud Functions and Firestore Rules, including permission to act as the runtime service account.
7. Save the secret.

Do not put the JSON key in a repository file, issue, commit, or chat message.

After the secret is added, run the **Firebase backend deploy** workflow from the Actions tab, or push a change to `functions/**`, `firestore.rules`, or `firebase.json`.

The workflow checks JavaScript syntax, installs Functions dependencies, then runs:

`firebase deploy --only firestore:rules,functions --project lini-a1bcf`

If the service account does not have the required IAM permissions, the workflow will show the exact deployment error in its logs.

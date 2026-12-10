# Mohana Travels – cloud sync, backup and restore

Your app now saves everything to **Cloud Firestore** and shows it live on up to **4 devices** with one login.
The schedule board, finder, fleet cards and look of the original app are kept. Phones need no APK update:
open the web address once and add it to the home screen (see step 6).

## What changed from the app you sent
* The APK was a single web page kept inside an Android shell, saving to the phone only. It is **not React**, so I kept it as plain JavaScript and replaced only its storage layer (`original/index.html` is untouched for reference).
* New screens: Trips, Customers, Payments & refunds, Expenses (jeep safari, boating, campfire, activities…), Reports (+CSV), Fleet & drivers, Documents, Settings.
* The old phone password and the SMS "forgot password" code are replaced by Firebase email login and a password-reset email (SMS needs the Android shell).
* Public enquiry mode is gone: every screen needs the login, as you chose.

## Setup (about 30 minutes, once)
1. **Firebase project.** console.firebase.google.com → Add project.
   * Build → Authentication → Get started → enable **Email/Password**. Then Users → **Add user** with the email and password you will use every day. Do this first.
   * Build → Firestore Database → Create database (production mode, region `asia-south1` Mumbai).
   * Build → Storage → Get started. Google may ask you to switch the project to the pay-as-you-go **Blaze** plan before Storage can be used. Light use like this normally costs little or nothing, but check the current pricing and set a budget alert.
2. **Connect the app.** Project settings → Your apps → add a **Web app** → copy the config into `public/firebase-config.js`. (These values are not secrets.)
3. **Lock it to you.** In **both** `firestore.rules` and `storage.rules`, replace `owner@example.com` with your login email (lower-case).
4. **Deploy.**
   ```
   npm install -g firebase-tools
   firebase login
   firebase use --add            # pick your project
   firebase deploy --only firestore,storage,hosting
   ```
   The app is then at `https://<project>.web.app`. For GitHub Pages or Vercel instead, upload the `public/` folder and add that domain in Authentication → Settings → Authorized domains.
5. **Move your old trips.** On the phone with the old app: Account → **Share backup**, send the text to yourself. In the new app: Settings → *Import from the old Mohana Trips app* → paste → Import. Trips already imported are skipped, so it is safe to repeat. Do this **before** uninstalling the old app. Trips that overlap each other are listed and not imported.
6. **Install on each phone.** Android: Chrome → ⋮ → Install app. iPhone/iPad: Safari → Share → Add to Home Screen. Computers: open the address and sign in.
7. **Optional – nightly backup with nobody logged in.** `firebase deploy --only functions` (needs Blaze). Without it, the first phone opened each day makes the daily backup.

To rebuild after editing source: `npm install && node build.mjs` (writes `public/`).

## How the requirements are met
| Requirement | How |
|---|---|
| One login, 4 phones | One Firebase account. Each phone registers in `deviceRegistry/main`; a 5th phone is stopped and offered to remove one. Rules also refuse to store more than 4. |
| Live sync | Firestore listeners on every collection. Add/edit/delete on one phone appears on the others in about a second. |
| Sync status / last backup | Pill in the header (Synced · time, Syncing…, Offline · N waiting). Tooltip and Settings show last sync and last cloud backup. |
| Offline | The page is cached and Firestore keeps a local copy. Changes made offline are queued and sent when the internet returns. |
| No duplicates | Record IDs are made on the phone before saving, so retries cannot create a second record. Buttons lock after one tap. Old-app import skips known IDs. |
| Older data must not overwrite newer | Edits send only the changed fields. If another phone changed the same field meanwhile, you get a warning with *Overwrite anyway*. Two phones booking the same vehicle offline are flagged on the board once they sync. |
| New phone restore | Log in → data downloads automatically (trips, customers, payments, expenses, documents). |
| Devices | Settings → Devices lists them with **Log out**. A removed phone signs itself out and wipes its local copy as soon as it is online. |
| Security | Login required; rules allow only your email; default deny; no passwords in the code; the Firebase web config is public by design. |
| Backups | Manual, automatic daily, full history in Storage (write-once), Restore from any entry, Download as a file. A safety backup is taken before every restore. |
| Accidental deletion | Deletes go to the recycle bin (Settings). Rules only allow permanent deletion of items already in the bin. |

## Please read: limits
* The 4-device limit is enforced by the app and the registry, not by Firebase itself. A technically skilled person with your password could read data without registering. For a stolen phone, use *Log out* **and** change the password.
* A removed phone that is offline stays signed in until it reconnects.
* Backups copy the records; uploaded files stay in Storage and are protected by the delete rules, but are not copied into each backup.
* Browsers can clear offline data on a phone that is not used for a long time. Anything already synced is safe in the cloud.
* The Android APK is not rebuilt. If you want an APK again, send the Android Studio project and the signing key, or wrap this web address.

## What was tested here
Real Firebase could not be reached from my workspace, so I ran the app's real code against a stand-in cloud (`tests/`): **52 checks pass** covering login/wrong password, 4 phones seeing one another's trips, payments, refunds and expenses, edits, delete and recycle-bin restore, conflict warnings, offline add then sync (single copy), double-booking flag, 4-device limit and remote logout, manual backup then restore, document upload, old-app import, password change, logout and sign-in on a new phone.

**Not tested** (needs your Firebase project): the security rules themselves, real offline persistence in Chrome/Safari, email password reset, the nightly Cloud Function, and the install-to-home-screen steps. Run this checklist once after deploying: sign in on 4 devices; add a trip on one and watch it appear on the rest; turn one phone to airplane mode, add a trip, then reconnect; try a 5th device; Back up now, change something, Restore; log out and back in on another device.

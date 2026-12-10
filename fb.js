// Firebase initialisation. The project keys come from public/firebase-config.js
// (Firebase web keys are meant to be public; access is protected by Auth + the security rules).
import { initializeApp } from "firebase/app";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { getStorage } from "firebase/storage";

const cfg = window.FIREBASE_CONFIG || {};
export const configured = !!(cfg.apiKey && cfg.projectId && !/YOUR_|PASTE/i.test(cfg.apiKey));

export let app = null, db = null, auth = null, storage = null;
if (configured) {
  app = initializeApp(cfg);
  // Firestore keeps a copy on the phone so the app opens and works offline;
  // changes made offline are queued and sent when the internet returns.
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    ignoreUndefinedProperties: true
  });
  auth = getAuth(app);
  storage = getStorage(app);
}

/*
  CLOUD SYNC (optional)

  Leave this as `null` to run in DEMO MODE: accounts and data are stored only
  in each visitor's own browser.

  To turn on real accounts + cross-device sync, create a Firebase project
  (see README.md in this folder), then replace `null` below with your web app
  config, for example:

  window.FIREBASE_CONFIG = {
    apiKey: "AIza...",
    authDomain: "your-project.firebaseapp.com",
    projectId: "your-project",
    appId: "1:1234567890:web:abcdef"
  };

  These values are safe to publish. Your data is protected by the Firestore
  security rules described in README.md, not by hiding this config.
*/
window.FIREBASE_CONFIG = null;

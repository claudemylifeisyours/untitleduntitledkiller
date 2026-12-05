/* Tests only: a signed-in Firebase stand-in (inlined in place of Firebase by FIREBASE_STUB). */
window.firebase = { initializeApp() { }, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: Object.assign(function () { this.setCustomParameters = () => { }; }, { credential: (id, at) => ({ id, at }) }) }) };
window.__auth = { currentUser: { uid: 'ua', displayName: 'alice', email: 'alice@example.com', photoURL: '', getIdToken: async () => 'dev:ua:alice@example.com' },
  getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); return () => { }; }, onIdTokenChanged() { return () => { }; },
  signOut: () => Promise.resolve(), signInWithCredential: async c => { window.__signedWith = c; return { user: window.__auth.currentUser }; } };

// Firebase: sign in by emailed link, and the account's copy of the data in
// Firestore under users/{uid}/{store}/{key}. Loaded only when
// cloud-config.js has settings, and only from Google's own servers; if it
// cannot load, the app carries on with this device only.

const SDK = 'https://www.gstatic.com/firebasejs/10.12.2';
const EMAIL_KEY = 'verses-email-for-sign-in';

let fb = null; // { auth, db, a: authModule, f: firestoreModule }

export async function initCloud(config) {
  if (!config) return null;
  const [app, a, f] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-auth.js`),
    import(`${SDK}/firebase-firestore.js`),
  ]);
  const fapp = app.initializeApp(config);
  const auth = a.getAuth(fapp);
  // Firestore keeps its own offline queue, so writes made with no signal are
  // sent when the device is back online.
  let db;
  try {
    db = f.initializeFirestore(fapp, { localCache: f.persistentLocalCache({ tabManager: f.persistentMultipleTabManager() }) });
  } catch {
    db = f.initializeFirestore(fapp, {});
  }
  fb = { auth, db, a, f };
  return fb;
}

const here = () => `${location.origin}${location.pathname}`;
const remember = (email) => { try { localStorage.setItem(EMAIL_KEY, email); } catch { /* private mode */ } };
const recall = () => { try { return localStorage.getItem(EMAIL_KEY); } catch { return null; } };
const forget = () => { try { localStorage.removeItem(EMAIL_KEY); } catch { /* fine */ } };

export async function sendSignInLink(email) {
  await fb.a.sendSignInLinkToEmail(fb.auth, email, { url: here(), handleCodeInApp: true });
  remember(email);
}

// Is this page load the sign-in link from the email?
export const isSignInLink = () => !!fb && fb.a.isSignInWithEmailLink(fb.auth, location.href);
export const rememberedEmail = recall;

export async function completeSignIn(email) {
  await fb.a.signInWithEmailLink(fb.auth, email, location.href);
  forget();
  history.replaceState(null, '', location.pathname); // drop the one-time code from the address
}

export const onUser = (fn) => fb.a.onAuthStateChanged(fb.auth, fn);
export const signOutCloud = () => fb.a.signOut(fb.auth);

// The remote side of the sync, for one signed-in user.
export function remoteFor(uid) {
  const { db, f } = fb;
  const col = (name) => f.collection(db, 'users', uid, name);
  const docId = (r, name) => String(name === 'verseMeta' ? r.verseId : name === 'sessions' ? r.uid : name === 'settings' ? r.key : r.id).replace(/\//g, '_');
  return {
    async getAll(name) {
      const snap = await f.getDocs(col(name));
      return snap.docs.map((d) => d.data());
    },
    async putMany(name, records) {
      // Firestore batches hold up to 500 writes.
      for (let i = 0; i < records.length; i += 400) {
        const batch = f.writeBatch(db);
        for (const r of records.slice(i, i + 400)) batch.set(f.doc(db, 'users', uid, name, docId(r, name)), JSON.parse(JSON.stringify(r)));
        await batch.commit();
      }
    },
  };
}

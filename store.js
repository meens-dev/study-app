// Saving: always to this device first (localStorage), then to Firebase when
// signed in. Firestore's offline cache queues writes made without internet and
// sends them when the phone is back online.
import { firebaseConfig } from './firebase-config.js';

const LS = 'study-state-v1';
const FB = 'https://www.gstatic.com/firebasejs/11.0.2/';
let fb = null, user = null, unsub = null;

export function loadLocal() {
  try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch { return null; }
}
export function saveLocal(S) {
  try { localStorage.setItem(LS, JSON.stringify(S)); } catch { /* storage full or blocked */ }
}

export const syncAvailable = () => !!(firebaseConfig && firebaseConfig.apiKey);
export const currentUser = () => user;

// onRemote(state|null) is called with the cloud copy; onStatus(code, detail) with sync state.
export async function initSync(onRemote, onStatus) {
  if (!syncAvailable()) { onStatus('local'); return; }
  try {
    const [appM, A, F] = await Promise.all([
      import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js'),
    ]);
    const app = appM.initializeApp(firebaseConfig);
    const auth = A.getAuth(app);
    let db;
    try {
      db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentSingleTabManager() }) });
    } catch { db = F.getFirestore(app); }
    fb = { A, F, auth, db };
    A.onAuthStateChanged(auth, (u) => {
      user = u ? { uid: u.uid, email: u.email } : null;
      if (unsub) { unsub(); unsub = null; }
      if (!u) { onStatus('signedout'); return; }
      onStatus('connecting', u.email);
      const ref = F.doc(db, 'users', u.uid);
      unsub = F.onSnapshot(ref, { includeMetadataChanges: true }, (snap) => {
        const m = snap.metadata;
        onStatus(m.hasPendingWrites ? 'pending' : m.fromCache ? 'offline' : 'synced', u.email);
        if (!m.hasPendingWrites) onRemote(snap.exists() ? snap.data().state : null);
      }, (e) => onStatus('error', e.message));
    });
  } catch (e) {
    onStatus('noload'); // first open with no internet: works locally, syncs next time
  }
}

export function pushState(S) {
  if (!fb || !user) return;
  const clean = JSON.parse(JSON.stringify(S)); // Firestore refuses undefined values
  fb.F.setDoc(fb.F.doc(fb.db, 'users', user.uid), { state: clean, updatedAt: fb.F.serverTimestamp() })
    .catch((e) => console.warn('sync write failed', e));
}

export async function signIn(email, pw, create) {
  if (!fb) throw new Error('Sync is not set up yet.');
  const { A, auth } = fb;
  if (create) await A.createUserWithEmailAndPassword(auth, email, pw);
  else await A.signInWithEmailAndPassword(auth, email, pw);
}
export async function resetPw(email) { if (fb) await fb.A.sendPasswordResetEmail(fb.auth, email); }
export async function signOut() { if (fb) await fb.A.signOut(fb.auth); }

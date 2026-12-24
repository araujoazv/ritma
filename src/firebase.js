// Zero-dependency Firebase loader using official Google CDN ESM modules (v11.4.0)
// Falls back cleanly to read-only Demo Mode when offline or when config is absent.

const FB_VER = '11.4.0';

let firebaseApp = null;
export let auth = null;
export let db = null;
let appMod = null;
let authMod = null;
let fsMod = null;
let initPromise = null;
let ready = false;

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
};

export function isFirebaseReady() {
  return ready && Boolean(auth && db && authMod && fsMod);
}

export async function initFirebase() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const cfgRes = await fetch('/firebase-applet-config.json', { cache: 'no-cache' });
      if (!cfgRes.ok) {
        console.info('Ritma: firebase-applet-config.json not found — running in demo mode.');
        return false;
      }
      const firebaseConfig = await cfgRes.json();
      if (!firebaseConfig || !firebaseConfig.apiKey || !firebaseConfig.projectId) {
        console.info('Ritma: invalid Firebase config — running in demo mode.');
        return false;
      }

      const [loadedApp, loadedAuth, loadedFs] = await Promise.all([
        import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-app.js`),
        import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-auth.js`),
        import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-firestore.js`)
      ]);

      appMod = loadedApp;
      authMod = loadedAuth;
      fsMod = loadedFs;

      firebaseApp = appMod.initializeApp(firebaseConfig);
      auth = authMod.getAuth(firebaseApp);
      db = fsMod.getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
      ready = true;
      return true;
    } catch (err) {
      console.info('Ritma: Firebase SDK unavailable (offline/demo mode).', err?.message || err);
      ready = false;
      return false;
    }
  })();
  return initPromise;
}

export function handleFirestoreError(error, operationType, path) {
  const u = auth?.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid ?? null,
      email: u?.email ?? null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId ?? null,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email
        })) || []
    }
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function normalizeLocalhostUrl() {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return null;
  }
  return standaloneUrl.toString();
}

export function isPopupFallbackError(err) {
  const code = err?.code || '';
  return (
    code === 'auth/popup-blocked' ||
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    code === 'auth/unauthorized-domain'
  );
}

export async function signInWithGoogle() {
  const normalized = normalizeLocalhostUrl();
  if (!normalized) return null;
  if (!ready) await initFirebase();
  if (!ready || !authMod || !auth) {
    throw new Error('firebase-unavailable');
  }
  const provider = new authMod.GoogleAuthProvider();
  const cred = await authMod.signInWithPopup(auth, provider);
  return cred.user;
}

export async function signOut(authInst = auth) {
  if (!ready || !authMod || !authInst) return;
  return authMod.signOut(authInst);
}

export function onAuthStateChanged(authInst, cb) {
  if (!ready || !authMod || !authInst) {
    cb(null);
    return () => {};
  }
  return authMod.onAuthStateChanged(authInst, cb);
}

export const collection = (...args) => fsMod.collection(...args);
export const doc = (...args) => fsMod.doc(...args);
export const query = (...args) => fsMod.query(...args);
export const where = (...args) => fsMod.where(...args);
export const onSnapshot = (...args) => fsMod.onSnapshot(...args);
export const setDoc = (...args) => fsMod.setDoc(...args);
export const updateDoc = (...args) => fsMod.updateDoc(...args);
export const deleteDoc = (...args) => fsMod.deleteDoc(...args);
export const writeBatch = (...args) => fsMod.writeBatch(...args);
export const serverTimestamp = () => fsMod.serverTimestamp();

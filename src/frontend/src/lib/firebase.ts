import type { FirebaseApp } from "firebase/app";
import type { Auth, User } from "firebase/auth";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
};

export function isFirebaseConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId);
}

let _app: FirebaseApp | null = null;
let _auth: Auth | null = null;

async function getFirebaseAuthAsync(): Promise<Auth | null> {
  if (!isFirebaseConfigured()) return null;
  if (_auth) return _auth;

  const [{ getApps, initializeApp }, { getAuth }] = await Promise.all([
    import("firebase/app"),
    import("firebase/auth"),
  ]);

  if (!_app) {
    _app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }
  _auth = getAuth(_app);
  return _auth;
}

export async function signInWithGoogleFirebase(): Promise<User | null> {
  const auth = await getFirebaseAuthAsync();
  if (!auth) return null;
  const { GoogleAuthProvider, signInWithPopup } = await import("firebase/auth");
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signOutFirebase(): Promise<void> {
  if (!isFirebaseConfigured()) return;
  const auth = await getFirebaseAuthAsync();
  if (auth) {
    const { signOut } = await import("firebase/auth");
    await signOut(auth);
  }
}

export function subscribeFirebaseAuth(callback: (user: User | null) => void): () => void {
  if (!isFirebaseConfigured()) {
    callback(null);
    return () => {};
  }

  let cancelled = false;
  let unsubscribe: (() => void) | null = null;

  Promise.all([getFirebaseAuthAsync(), import("firebase/auth")])
    .then(([auth, { onAuthStateChanged }]) => {
      if (cancelled) return;
      if (!auth) {
        callback(null);
        return;
      }
      unsubscribe = onAuthStateChanged(auth, callback);
    })
    .catch(() => {
      if (!cancelled) callback(null);
    });

  return () => {
    cancelled = true;
    unsubscribe?.();
  };
}

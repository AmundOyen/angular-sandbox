import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  initializeAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';

import { firebaseApp } from '../firebase/firebase-app';
import { AppUser, AuthBackend } from './auth-backend';

export function createFirebaseAuthBackend(): AuthBackend {
  // initializeAuth instead of getAuth, so only the popup flow and local persistence are bundled.
  const auth = initializeAuth(firebaseApp(), {
    persistence: browserLocalPersistence,
    popupRedirectResolver: browserPopupRedirectResolver,
  });
  return {
    onUserChanged: (listener) => onAuthStateChanged(auth, (user) => listener(toAppUser(user))),
    signInWithGoogle: async () => {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    },
    signOut: () => signOut(auth),
  };
}

function toAppUser(user: User | null): AppUser | null {
  return user
    ? {
        uid: user.uid,
        displayName: user.displayName,
        email: user.email,
        photoURL: user.photoURL,
      }
    : null;
}

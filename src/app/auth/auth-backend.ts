import { InjectionToken } from '@angular/core';

/** The signed-in user, as the app sees it. */
export interface AppUser {
  readonly uid: string;
  readonly displayName: string | null;
  readonly email: string | null;
  readonly photoURL: string | null;
}

/** What the app needs from an authentication provider. Implemented with Firebase Auth. */
export interface AuthBackend {
  /** Calls `listener` with the current user now (once known) and on every change. */
  onUserChanged(listener: (user: AppUser | null) => void): () => void;
  /** Signs in with a Google account in a popup. Rejects with an error that has a `code`. */
  signInWithGoogle(): Promise<void>;
  signOut(): Promise<void>;
}

/** Loads the auth backend. The default loads Firebase Auth in its own chunk. */
export const AUTH_BACKEND = new InjectionToken<() => Promise<AuthBackend>>('AUTH_BACKEND', {
  providedIn: 'root',
  factory: () => () => import('./firebase-auth-backend').then((m) => m.createFirebaseAuthBackend()),
});

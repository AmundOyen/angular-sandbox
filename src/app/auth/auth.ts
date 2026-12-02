import { computed, inject, Injectable, InjectionToken, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AppUser, AUTH_BACKEND, AuthBackend } from './auth-backend';

/** Reloads the page. A token so tests can replace it. */
export const PAGE_RELOAD = new InjectionToken<() => void>('PAGE_RELOAD', {
  providedIn: 'root',
  factory: () => () => location.reload(),
});

/** Who is signed in, and signing in and out with Google. Call {@link init} once at startup. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly loadBackend = inject(AUTH_BACKEND);
  private readonly reload = inject(PAGE_RELOAD);
  private backend: Promise<AuthBackend> | null = null;

  private readonly currentUser = signal<AppUser | null>(null);

  /** The signed-in user, or `null`. Known once {@link init} has resolved. */
  readonly user = this.currentUser.asReadonly();
  readonly signedIn = computed(() => this.currentUser() !== null);

  /**
   * Loads the auth backend and resolves once the first user state (from a previous session) is
   * known. Never rejects: if the backend can't load (e.g. offline), the user counts as signed out
   * and signing in reports the error.
   */
  init(): Promise<void> {
    return new Promise((resolve) => {
      this.getBackend()
        .then((backend) =>
          backend.onUserChanged((user) => {
            this.currentUser.set(user);
            resolve();
          }),
        )
        .catch((error: unknown) => {
          console.error('Could not load sign-in', error);
          this.backend = null;
          resolve();
        });
    });
  }

  async signIn(): Promise<void> {
    await (await this.getBackend()).signInWithGoogle();
  }

  /** Signs out and reloads, so nothing of this user's data stays in memory for the next one. */
  async signOut(): Promise<void> {
    await (await this.getBackend()).signOut();
    this.reload();
  }

  private getBackend(): Promise<AuthBackend> {
    this.backend ??= this.loadBackend();
    return this.backend;
  }
}

/** Sends signed-out users to the sign-in page, and back here after they sign in. */
export const authGuard: CanActivateFn = (_, state) =>
  inject(AuthService).signedIn() ||
  inject(Router).createUrlTree(['/sign-in'], { queryParams: { returnUrl: state.url } });

/** Keeps signed-in users off the sign-in page. */
export const signedOutGuard: CanActivateFn = () =>
  !inject(AuthService).signedIn() || inject(Router).createUrlTree(['/']);

/** A user-facing message for a failed sign-in, or `null` if the user just cancelled it. */
export function signInErrorMessage(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      return null;
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.';
    case 'auth/network-request-failed':
      return 'Could not reach Google. Check your connection and try again.';
    case 'auth/unauthorized-domain':
      return 'Sign-in is not enabled for this domain. Add it to the authorized domains in Firebase.';
    default:
      return 'Sign-in failed. Please try again.';
  }
}

/**
 * The URL to return to after sign-in. Only same-app paths are allowed, so a crafted link can't
 * send the user to another site.
 */
export function safeReturnUrl(value: string | null | undefined): string {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\')
    ? value
    : '/';
}

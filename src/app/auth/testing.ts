import { Provider } from '@angular/core';

import { PAGE_RELOAD } from './auth';
import { AppUser, AUTH_BACKEND, AuthBackend } from './auth-backend';

export const TEST_USER: AppUser = {
  uid: 'test-uid',
  displayName: 'Test User',
  email: 'test@example.com',
  photoURL: null,
};

/** An in-memory auth backend for tests. */
export class FakeAuthBackend implements AuthBackend {
  private listeners = new Set<(user: AppUser | null) => void>();
  signInError: unknown = null;
  readonly signIns: number[] = [];

  constructor(public user: AppUser | null = TEST_USER) {}

  onUserChanged(listener: (user: AppUser | null) => void): () => void {
    this.listeners.add(listener);
    queueMicrotask(() => listener(this.user));
    return () => this.listeners.delete(listener);
  }

  async signInWithGoogle(): Promise<void> {
    this.signIns.push(Date.now());
    if (this.signInError) {
      throw this.signInError;
    }
    this.setUser(TEST_USER);
  }

  async signOut(): Promise<void> {
    this.setUser(null);
  }

  setUser(user: AppUser | null): void {
    this.user = user;
    this.listeners.forEach((listener) => listener(user));
  }
}

/** Provides `backend` as the auth backend and a no-op page reload. */
export function provideFakeAuth(backend: FakeAuthBackend, reload = () => {}): Provider[] {
  return [
    { provide: AUTH_BACKEND, useValue: () => Promise.resolve(backend) },
    { provide: PAGE_RELOAD, useValue: reload },
  ];
}

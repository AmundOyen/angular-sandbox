import { DestroyRef, inject, Signal, signal, WritableSignal } from '@angular/core';

import { CloudDocument } from './kanban-cloud';

/** How long to wait after a change before saving to the cloud, so quick edits are saved together. */
export const SAVE_DELAY_MS = 400;

/**
 * - `connecting`: loading from the cloud.
 * - `synced`: the cloud has every change.
 * - `saving`: changes are on their way to the cloud (or waiting for the connection to return).
 * - `error`: the cloud can't be reached or refused the data; changes are kept in this browser.
 */
export type SyncStatus = 'connecting' | 'synced' | 'saving' | 'error';

export interface SyncedStateOptions<T> {
  /** The state to start from, e.g. restored from `localStorage`. */
  readonly initial: T;
  /** Where every change is cached in `localStorage`, or `null` to not cache it. */
  readonly storageKey: string | null;
  /** Connects to the document in the cloud, or `null` when there is no user to sync for. */
  readonly connect: (() => Promise<CloudDocument<T>>) | null;
  /** Merges `incoming` into `local`; `changed` tells whether the result differs from `local`. */
  readonly merge: (local: T, incoming: T) => { state: T; changed: boolean };
  /**
   * Whether `state` was never changed here, e.g. the default state of a new browser. Such a state
   * is replaced by what the cloud has rather than merged into it, so it can't bring back items
   * that were deleted too long ago to still be recorded as deleted.
   */
  readonly isPristine?: (state: T) => boolean;
  /** Whether saving to the cloud is allowed, e.g. not after the document was deleted. */
  readonly canSave?: () => boolean;
  /** Names the data in error messages. */
  readonly label: string;
}

/**
 * State that is cached in `localStorage` and synced with a document in the cloud: changes from
 * other tabs and devices are merged in, and local changes are saved shortly after they are made.
 * A change that is still waiting to be saved when the state is destroyed is saved right away.
 *
 * Create it in an injection context; it stops syncing when that context is destroyed.
 */
export class SyncedState<T> {
  private readonly state: WritableSignal<T>;
  private readonly status = signal<SyncStatus>('connecting');

  readonly value: Signal<T>;
  readonly syncStatus: Signal<SyncStatus> = this.status.asReadonly();

  private document: CloudDocument<T> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private saving: Promise<void> = Promise.resolve();
  private savesInFlight = 0;

  constructor(private readonly options: SyncedStateOptions<T>) {
    this.state = signal(options.initial);
    this.value = this.state.asReadonly();
    let stopWatching = () => {};
    let destroyed = false;
    inject(DestroyRef).onDestroy(() => {
      destroyed = true;
      stopWatching();
      if (this.saveTimer !== undefined) {
        clearTimeout(this.saveTimer);
        this.save();
      }
    });
    if (!options.connect) {
      this.status.set('error');
      return;
    }
    options
      .connect()
      .then((document) => {
        if (destroyed) {
          return;
        }
        this.document = document;
        stopWatching = document.watch(
          (remote) => this.receive(remote),
          (error) => this.fail(error),
        );
      })
      .catch((error: unknown) => this.fail(error));
  }

  /** Applies a local change: caches it and saves it soon. */
  set(state: T): void {
    this.state.set(state);
    writeJson(this.options.storageKey, state);
    this.saveSoon();
  }

  /** Merges the state from the cloud into this one, and saves back whatever the cloud lacks. */
  private receive(remote: T | null): void {
    const local = this.state();
    if (remote && this.options.isPristine?.(local)) {
      this.state.set(remote);
      writeJson(this.options.storageKey, remote);
    } else if (remote) {
      const merged = this.options.merge(local, remote);
      if (merged.changed) {
        this.state.set(merged.state);
        writeJson(this.options.storageKey, merged.state);
      }
    }
    // Compared by timestamps, so two devices can't keep overwriting each other.
    const cloudIsBehind = !remote || this.options.merge(remote, this.state()).changed;
    if (cloudIsBehind) {
      this.saveSoon(0);
    } else if (this.saveTimer === undefined && this.savesInFlight === 0) {
      this.status.set('synced');
    }
  }

  private fail(error: unknown): void {
    console.error(`Syncing the ${this.options.label} failed`, error);
    this.status.set('error');
  }

  /** Saves after `delay`. After an error, each new change tries again. */
  private saveSoon(delay = SAVE_DELAY_MS): void {
    if (!this.document) {
      // Not connected yet: the first snapshot from the cloud saves whatever it lacks.
      return;
    }
    this.status.set('saving');
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), delay);
  }

  private save(): void {
    const document = this.document;
    this.saveTimer = undefined;
    if (!document) {
      return;
    }
    this.savesInFlight++;
    // One save at a time, always of the latest state.
    this.saving = this.saving.then(async () => {
      try {
        if (this.options.canSave?.() ?? true) {
          await document.save(this.state());
        }
        this.savesInFlight--;
        if (this.saveTimer === undefined && this.savesInFlight === 0) {
          this.status.set('synced');
        }
      } catch (error) {
        this.savesInFlight--;
        this.fail(error);
      }
    });
  }
}

export function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

// Storage can be unavailable (private mode, quota); the state then still syncs with the cloud.
export function writeJson(key: string | null, value: unknown): void {
  try {
    if (key) {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore: see above.
  }
}

export function removeJson(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore: see writeJson.
  }
}

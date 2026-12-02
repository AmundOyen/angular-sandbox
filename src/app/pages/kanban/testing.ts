import { Provider } from '@angular/core';

import { FakeAuthBackend, provideFakeAuth } from '../../auth/testing';
import { BoardState } from './kanban-board';
import { KANBAN_CLOUD, KanbanCloud } from './kanban-cloud';

/** An in-memory cloud for tests. By default it never answers, like being offline. */
export class FakeKanbanCloud implements KanbanCloud {
  /** The stored board. `undefined` means the cloud never answers. */
  remote: BoardState | null | undefined = undefined;
  readonly saves: BoardState[] = [];
  saveError: unknown = null;
  private onRemote?: (state: BoardState | null) => void;
  private onError?: (error: unknown) => void;

  watch(onRemote: (state: BoardState | null) => void, onError: (error: unknown) => void) {
    this.onRemote = onRemote;
    this.onError = onError;
    if (this.remote !== undefined) {
      const remote = this.remote;
      queueMicrotask(() => onRemote(remote));
    }
    return () => {
      this.onRemote = undefined;
    };
  }

  async save(state: BoardState): Promise<void> {
    if (this.saveError) {
      throw this.saveError;
    }
    this.saves.push(state);
    this.remote = state;
  }

  /** Simulates another device changing the board. */
  emit(state: BoardState | null): void {
    this.remote = state;
    this.onRemote?.(state);
  }

  fail(error: unknown): void {
    this.onError?.(error);
  }
}

/** Provides a signed-in test user and `cloud` as the kanban cloud. */
export function provideKanbanTesting(
  cloud: FakeKanbanCloud,
  backend = new FakeAuthBackend(),
): Provider[] {
  return [
    provideFakeAuth(backend),
    { provide: KANBAN_CLOUD, useValue: () => Promise.resolve(cloud) },
  ];
}

import { Provider } from '@angular/core';

import { FakeAuthBackend, provideFakeAuth } from '../../auth/testing';
import { BoardListState, DEFAULT_BOARD_ID } from './board-list';
import { BoardState } from './kanban-board';
import { CloudDocument, KANBAN_CLOUD, KanbanCloud } from './kanban-cloud';

/** An in-memory cloud document for tests. By default it never answers, like being offline. */
export class FakeCloudDocument<T> implements CloudDocument<T> {
  /** The stored document. `undefined` means the cloud never answers. */
  remote: T | null | undefined = undefined;
  readonly saves: T[] = [];
  saveError: unknown = null;
  private onRemote?: (state: T | null) => void;
  private onError?: (error: unknown) => void;

  watch(onRemote: (state: T | null) => void, onError: (error: unknown) => void) {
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

  async save(state: T): Promise<void> {
    if (this.saveError) {
      throw this.saveError;
    }
    this.saves.push(state);
    this.remote = state;
  }

  /** Simulates another device changing the document. */
  emit(state: T | null): void {
    this.remote = state;
    this.onRemote?.(state);
  }

  fail(error: unknown): void {
    this.onError?.(error);
  }
}

/** An in-memory cloud for tests. By default it never answers, like being offline. */
export class FakeKanbanCloud implements KanbanCloud {
  readonly list = new FakeCloudDocument<BoardListState>();
  readonly boards = new Map<string, FakeCloudDocument<BoardState>>();
  readonly deletedBoards: string[] = [];

  boardList(): FakeCloudDocument<BoardListState> {
    return this.list;
  }

  /** The board's document, created on first use. */
  board(boardId = DEFAULT_BOARD_ID): FakeCloudDocument<BoardState> {
    let board = this.boards.get(boardId);
    if (!board) {
      board = new FakeCloudDocument();
      this.boards.set(boardId, board);
    }
    return board;
  }

  async deleteBoard(boardId: string): Promise<void> {
    this.deletedBoards.push(boardId);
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

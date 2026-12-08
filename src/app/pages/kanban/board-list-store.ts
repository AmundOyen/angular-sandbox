import { computed, effect, inject, Injectable } from '@angular/core';

import { AuthService } from '../../auth/auth';
import {
  BoardListState,
  defaultBoardList,
  KanbanBoardInfo,
  mergeBoardLists,
  parseBoardListState,
} from './board-list';
import { createId, pruneTombstones, timestamp } from './kanban-board';
import { KANBAN_CLOUD } from './kanban-cloud';
import { boardListStorageKey, kanbanStorageKey } from './storage-keys';
import { readJson, removeJson, SyncedState } from './synced-state';

/**
 * Holds the signed-in user's list of kanban boards: their ids and names. The columns and tasks
 * of each board are kept by a {@link KanbanStore}. The list is cached in `localStorage` and synced
 * with the cloud like a board is.
 *
 * The user is read once, when the store is created: the boards are behind sign-in, and signing
 * out reloads the app, so the user can't change while the store exists.
 */
@Injectable({ providedIn: 'root' })
export class BoardListStore {
  private readonly uid = inject(AuthService).user()?.uid ?? null;
  private readonly connectCloud = inject(KANBAN_CLOUD);
  private readonly cloud = this.uid ? this.connectCloud(this.uid) : null;

  /** The list a new browser starts with, until it changes or the cloud's list replaces it. */
  private readonly fresh = defaultBoardList();

  private readonly synced = new SyncedState<BoardListState>({
    initial: this.restore(),
    storageKey: this.uid && boardListStorageKey(this.uid),
    connect: this.cloud && (() => this.cloud!.then((cloud) => cloud.boardList())),
    merge: (local, incoming) => mergeBoardLists(local, incoming),
    isPristine: (state) => state === this.fresh,
    label: 'list of kanban boards',
  });

  readonly boards = computed(() => this.synced.value().boards);
  readonly syncStatus = this.synced.syncStatus;
  /** The list with its deletions. */
  readonly listState = this.synced.value;

  constructor() {
    // Forget the cached copies of deleted boards, including those deleted on another device.
    effect(() => {
      const { boards, deleted } = this.listState();
      Object.keys(deleted)
        .filter((id) => !boards.some((board) => board.id === id))
        .forEach((id) => this.forgetBoard(id));
    });
  }

  find(boardId: string): KanbanBoardInfo | undefined {
    return this.boards().find((board) => board.id === boardId);
  }

  /** Whether the board was deleted (here or on another device). */
  isDeleted(boardId: string): boolean {
    return boardId in this.listState().deleted && !this.find(boardId);
  }

  addBoard(name: string): KanbanBoardInfo {
    const board: KanbanBoardInfo = { id: createId(), name, updatedAt: timestamp() };
    this.update((boards) => [...boards, board]);
    return board;
  }

  renameBoard(boardId: string, name: string): void {
    this.update((boards) =>
      boards.map((board) =>
        board.id === boardId ? { ...board, name, updatedAt: timestamp() } : board,
      ),
    );
  }

  /**
   * Removes the board from the list, recording it as deleted, and deletes its columns and tasks
   * from the cloud and from this browser.
   */
  removeBoard(boardId: string): void {
    if (!this.find(boardId)) {
      return;
    }
    this.update((boards) => boards.filter((board) => board.id !== boardId), boardId);
    this.cloud
      ?.then((cloud) => cloud.deleteBoard(boardId))
      .catch((error: unknown) => console.error('Deleting the kanban board failed', error));
  }

  private update(
    fn: (boards: readonly KanbanBoardInfo[]) => readonly KanbanBoardInfo[],
    deletedId?: string,
  ): void {
    const { boards, deleted } = this.listState();
    this.synced.set({
      boards: fn(boards),
      deleted: pruneTombstones(deletedId ? { ...deleted, [deletedId]: timestamp() } : deleted),
    });
  }

  private forgetBoard(boardId: string): void {
    if (this.uid) {
      removeJson(kanbanStorageKey(this.uid, boardId));
    }
  }

  /** The cached list, else the default list. */
  private restore(): BoardListState {
    const saved = this.uid ? parseBoardListState(readJson(boardListStorageKey(this.uid))) : null;
    return saved ? { ...saved, deleted: pruneTombstones(saved.deleted) } : this.fresh;
  }
}

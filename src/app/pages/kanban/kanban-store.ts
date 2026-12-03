import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';

import { AuthService } from '../../auth/auth';
import {
  BoardState,
  createId,
  defaultBoard,
  insert,
  KanbanBoard,
  KanbanColumn,
  KanbanTask,
  mergeBoards,
  MergeResult,
  move,
  parseBoardState,
  pruneTombstones,
  TaskContent,
  timestamp,
} from './kanban-board';
import { KANBAN_CLOUD, KanbanCloud } from './kanban-cloud';

/** Where the board was kept before sign-in existed. Moved to the first user who opens the board. */
export const LEGACY_KANBAN_STORAGE_KEY = 'angular-sandbox.kanban.board';

/** Each user's board is cached in `localStorage` under their own key. */
export function kanbanStorageKey(uid: string): string {
  return `${LEGACY_KANBAN_STORAGE_KEY}.${uid}`;
}

/** How long to wait after a change before saving to the cloud, so quick edits are saved together. */
export const SAVE_DELAY_MS = 400;

/**
 * - `connecting`: loading the board from the cloud.
 * - `synced`: the cloud has every change.
 * - `saving`: changes are on their way to the cloud (or waiting for the connection to return).
 * - `error`: the cloud can't be reached or refused the board; changes are kept in this browser.
 */
export type SyncStatus = 'connecting' | 'synced' | 'saving' | 'error';

/** Undoes a change. Returns `false` when it can no longer be undone. */
export type Undo = () => boolean;

/**
 * Holds the signed-in user's kanban board. Every change is cached in `localStorage` and synced
 * with the user's board in the cloud, merging changes from other tabs and devices.
 *
 * The user is read once, when the store is created: the board is behind sign-in, and signing
 * out reloads the app, so the user can't change while the store exists.
 */
@Injectable({ providedIn: 'root' })
export class KanbanStore {
  private readonly uid = inject(AuthService).user()?.uid ?? null;
  private readonly connectCloud = inject(KANBAN_CLOUD);

  private readonly state = signal<BoardState>(this.restore());
  private readonly status = signal<SyncStatus>('connecting');

  readonly columns = computed(() => this.state().columns);
  readonly syncStatus = this.status.asReadonly();
  /** The board with its deletions, e.g. to export it. */
  readonly boardState = this.state.asReadonly();

  private cloud: KanbanCloud | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private saving: Promise<void> = Promise.resolve();
  private savesInFlight = 0;

  constructor() {
    let stopWatching = () => {};
    let destroyed = false;
    inject(DestroyRef).onDestroy(() => {
      destroyed = true;
      clearTimeout(this.saveTimer);
      stopWatching();
    });
    if (!this.uid) {
      this.status.set('error');
      return;
    }
    this.connectCloud(this.uid)
      .then((cloud) => {
        if (destroyed) {
          return;
        }
        this.cloud = cloud;
        stopWatching = cloud.watch(
          (remote) => this.receive(remote),
          (error) => this.fail(error),
        );
      })
      .catch((error: unknown) => this.fail(error));
  }

  addColumn(name: string): KanbanColumn {
    const column: KanbanColumn = { id: createId(), name, updatedAt: timestamp(), tasks: [] };
    this.update((board) => [...board, column]);
    return column;
  }

  renameColumn(columnId: string, name: string): void {
    this.update((board) =>
      board.map((column) =>
        column.id === columnId ? { ...column, name, updatedAt: timestamp() } : column,
      ),
    );
  }

  /** Moves a column. Only the moved column counts as updated. */
  moveColumn(from: number, to: number): void {
    const column = this.columns()[from];
    if (from !== to && column) {
      this.update((board) =>
        move(board, from, to).map((c) => (c === column ? { ...c, updatedAt: timestamp() } : c)),
      );
    }
  }

  /** Removes the column and its tasks, recording them as deleted. */
  removeColumn(columnId: string): Undo {
    const index = this.columns().findIndex((column) => column.id === columnId);
    if (index === -1) {
      return () => false;
    }
    const column = this.columns()[index];
    this.update(
      (board) => board.filter((c) => c.id !== columnId),
      [column.id, ...column.tasks.map((task) => task.id)],
    );
    return () => {
      if (this.columns().some((c) => c.id === columnId)) {
        return false;
      }
      // Restamped, so the restored column wins over its deletion on other devices too.
      this.update((board) => insert(board, restamp(column), index));
      return true;
    };
  }

  /**
   * Merges an imported board into this one; see {@link mergeBoards}. Undo puts back the board
   * as it was before the merge.
   */
  mergeBoard(incoming: BoardState): MergeResult & { undo: Undo } {
    const before = this.state();
    const result = mergeBoards(before, incoming);
    if (!result.changed) {
      return { ...result, undo: () => false };
    }
    this.set(result.state);
    const merged = this.state();
    return {
      ...result,
      undo: () => {
        // Only undo while the board is unchanged, so later edits are never lost silently.
        if (this.state() !== merged) {
          return false;
        }
        this.set(revertTo(before, merged));
        return true;
      },
    };
  }

  addTask(columnId: string, content: TaskContent): KanbanTask {
    const task: KanbanTask = { id: createId(), ...content, updatedAt: timestamp() };
    this.updateColumn(columnId, (tasks) => [...tasks, task]);
    return task;
  }

  updateTask(taskId: string, content: TaskContent): void {
    this.update((board) =>
      board.map((column) =>
        column.tasks.some((task) => task.id === taskId)
          ? {
              ...column,
              tasks: column.tasks.map((task) =>
                task.id === taskId ? { ...task, ...content, updatedAt: timestamp() } : task,
              ),
            }
          : column,
      ),
    );
  }

  /**
   * Moves a task to `index` in the target column, which may be the column it is in. Only the
   * moved task counts as updated.
   */
  moveTask(taskId: string, toColumnId: string, index: number): void {
    const from = this.locateTask(taskId);
    if (!from || !this.columns().some((column) => column.id === toColumnId)) {
      return;
    }
    const task = { ...from.column.tasks[from.index], updatedAt: timestamp() };
    if (from.column.id === toColumnId) {
      if (from.index !== index) {
        this.updateColumn(toColumnId, (tasks) =>
          move(tasks, from.index, index).map((t) => (t.id === taskId ? task : t)),
        );
      }
      return;
    }
    this.update((board) =>
      board.map((column) => {
        if (column.id === from.column.id) {
          return { ...column, tasks: column.tasks.filter((t) => t.id !== taskId) };
        }
        if (column.id === toColumnId) {
          return { ...column, tasks: insert(column.tasks, task, index) };
        }
        return column;
      }),
    );
  }

  /** Removes the task, recording it as deleted. */
  removeTask(taskId: string): Undo {
    const from = this.locateTask(taskId);
    if (!from) {
      return () => false;
    }
    const columnId = from.column.id;
    const task = from.column.tasks[from.index];
    this.updateColumn(columnId, (tasks) => tasks.filter((t) => t.id !== taskId), [taskId]);
    return () => {
      // The task's column may have been deleted in the meantime.
      if (this.locateTask(taskId) || !this.columns().some((column) => column.id === columnId)) {
        return false;
      }
      this.updateColumn(columnId, (tasks) =>
        insert(tasks, { ...task, updatedAt: timestamp() }, from.index),
      );
      return true;
    };
  }

  /**
   * Removes every task in the column, recording them as deleted, and keeps the column. Undo puts
   * them back at the top of the column in their old order, except any that are on the board again.
   */
  clearColumn(columnId: string): Undo {
    const column = this.columns().find((c) => c.id === columnId);
    if (!column || column.tasks.length === 0) {
      return () => false;
    }
    const cleared = column.tasks;
    this.updateColumn(
      columnId,
      () => [],
      cleared.map((task) => task.id),
    );
    return () => {
      const restorable = cleared.filter((task) => !this.locateTask(task.id));
      if (!this.columns().some((c) => c.id === columnId) || restorable.length === 0) {
        return false;
      }
      // Restamped, so the restored tasks win over their deletion on other devices too.
      const updatedAt = timestamp();
      this.updateColumn(columnId, (tasks) => [
        ...restorable.map((task) => ({ ...task, updatedAt })),
        ...tasks,
      ]);
      return true;
    };
  }

  /** Merges the board from the cloud into this one, and saves back whatever the cloud lacks. */
  private receive(remote: BoardState | null): void {
    const local = this.state();
    if (remote) {
      const merged = mergeBoards(local, remote);
      if (merged.changed) {
        this.state.set(merged.state);
        writeState(this.storageKey(), merged.state);
      }
    }
    // Compared by timestamps, so two devices can't keep overwriting each other.
    const cloudIsBehind = !remote || mergeBoards(remote, local).changed;
    if (cloudIsBehind) {
      this.saveSoon(0);
    } else if (this.saveTimer === undefined && this.savesInFlight === 0) {
      this.status.set('synced');
    }
  }

  private fail(error: unknown): void {
    console.error('Kanban board sync failed', error);
    this.status.set('error');
  }

  /** Saves the board after `delay`. After an error, each new change tries again. */
  private saveSoon(delay = SAVE_DELAY_MS): void {
    const cloud = this.cloud;
    if (!cloud) {
      // Not connected yet: the first snapshot from the cloud saves whatever it lacks.
      return;
    }
    this.status.set('saving');
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined;
      this.savesInFlight++;
      // One save at a time, always of the latest board.
      this.saving = this.saving.then(async () => {
        try {
          await cloud.save(this.state());
          this.savesInFlight--;
          if (this.saveTimer === undefined && this.savesInFlight === 0) {
            this.status.set('synced');
          }
        } catch (error) {
          this.savesInFlight--;
          this.fail(error);
        }
      });
    }, delay);
  }

  private locateTask(taskId: string): { column: KanbanColumn; index: number } | null {
    for (const column of this.columns()) {
      const index = column.tasks.findIndex((task) => task.id === taskId);
      if (index !== -1) {
        return { column, index };
      }
    }
    return null;
  }

  private updateColumn(
    columnId: string,
    fn: (tasks: readonly KanbanTask[]) => readonly KanbanTask[],
    deletedIds: readonly string[] = [],
  ): void {
    this.update(
      (board) =>
        board.map((column) =>
          column.id === columnId ? { ...column, tasks: fn(column.tasks) } : column,
        ),
      deletedIds,
    );
  }

  /** Applies a change to the columns, recording `deletedIds` as deleted now. */
  private update(
    fn: (board: KanbanBoard) => KanbanBoard,
    deletedIds: readonly string[] = [],
  ): void {
    const { columns, deleted } = this.state();
    const deletedAt = timestamp();
    this.set({
      columns: fn(columns),
      deleted: deletedIds.length
        ? { ...deleted, ...Object.fromEntries(deletedIds.map((id) => [id, deletedAt])) }
        : deleted,
    });
  }

  /** Applies a local change, dropping old deletions, and saves it. */
  private set(state: BoardState): void {
    const deleted = pruneTombstones(state.deleted);
    if (deleted !== state.deleted) {
      state = { ...state, deleted };
    }
    this.state.set(state);
    writeState(this.storageKey(), state);
    this.saveSoon();
  }

  private storageKey(): string | null {
    return this.uid && kanbanStorageKey(this.uid);
  }

  /** The cached board, else the board from before sign-in existed, else the default board. */
  private restore(): BoardState {
    const key = this.storageKey();
    const saved = key ? readState(key) : null;
    const cached = saved && { ...saved, deleted: pruneTombstones(saved.deleted) };
    if (cached || !key) {
      return cached ?? { columns: defaultBoard(), deleted: {} };
    }
    const legacy = readState(LEGACY_KANBAN_STORAGE_KEY);
    if (legacy) {
      writeState(key, legacy);
      removeState(LEGACY_KANBAN_STORAGE_KEY);
    }
    return legacy ?? { columns: defaultBoard(), deleted: {} };
  }
}

/** A copy of the column and its tasks, stamped as updated now. */
function restamp(column: KanbanColumn): KanbanColumn {
  const updatedAt = timestamp();
  return { ...column, updatedAt, tasks: column.tasks.map((task) => ({ ...task, updatedAt })) };
}

/**
 * The board `before`, restamped so it wins over `current` everywhere it syncs to, with the items
 * that only `current` has recorded as deleted.
 */
function revertTo(before: BoardState, current: BoardState): BoardState {
  const keep = new Set(before.columns.flatMap((c) => [c.id, ...c.tasks.map((t) => t.id)]));
  const deletedAt = timestamp();
  const added = current.columns
    .flatMap((c) => [c.id, ...c.tasks.map((t) => t.id)])
    .filter((id) => !keep.has(id));
  return {
    columns: before.columns.map(restamp),
    deleted: {
      ...current.deleted,
      ...Object.fromEntries(added.map((id) => [id, deletedAt])),
    },
  };
}

function readState(key: string): BoardState | null {
  try {
    return parseBoardState(JSON.parse(localStorage.getItem(key) ?? 'null'));
  } catch {
    return null;
  }
}

// Storage can be unavailable (private mode, quota); the board then still syncs with the cloud.
function writeState(key: string | null, state: BoardState): void {
  try {
    if (key) {
      localStorage.setItem(key, JSON.stringify(state));
    }
  } catch {
    // Ignore: see above.
  }
}

function removeState(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore: see writeState.
  }
}

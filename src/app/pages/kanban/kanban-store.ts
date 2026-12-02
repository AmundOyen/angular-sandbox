import { Injectable, signal } from '@angular/core';

import {
  createId,
  defaultBoard,
  insert,
  KanbanBoard,
  KanbanColumn,
  KanbanTask,
  mergeBoards,
  MergeResult,
  move,
  parseBoard,
  TaskContent,
  timestamp,
} from './kanban-board';

export const KANBAN_STORAGE_KEY = 'angular-sandbox.kanban.board';

/** Undoes a delete. Returns `false` when it can no longer be undone. */
export type Undo = () => boolean;

/** Holds the kanban board and saves every change to `localStorage`. */
@Injectable({ providedIn: 'root' })
export class KanbanStore {
  private readonly board = signal<KanbanBoard>(readBoard() ?? defaultBoard());

  readonly columns = this.board.asReadonly();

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
    const column = this.board()[from];
    if (from !== to && column) {
      this.update((board) =>
        move(board, from, to).map((c) => (c === column ? { ...c, updatedAt: timestamp() } : c)),
      );
    }
  }

  /** Removes the column and its tasks. */
  removeColumn(columnId: string): Undo {
    const index = this.board().findIndex((column) => column.id === columnId);
    if (index === -1) {
      return () => false;
    }
    const column = this.board()[index];
    this.update((board) => board.filter((c) => c.id !== columnId));
    return () => {
      if (this.board().some((c) => c.id === columnId)) {
        return false;
      }
      this.update((board) => insert(board, column, index));
      return true;
    };
  }

  /**
   * Merges an imported board into this one; see {@link mergeBoards}. Undo restores the board
   * as it was before the merge.
   */
  mergeBoard(incoming: KanbanBoard): MergeResult & { undo: Undo } {
    const result = mergeBoards(this.board(), incoming);
    return { ...result, undo: this.replaceBoard(result.board) };
  }

  /** Replaces the whole board. Undo restores the previous board while nothing else changed. */
  replaceBoard(board: KanbanBoard): Undo {
    const previous = this.board();
    this.update(() => board);
    const replaced = this.board();
    return () => {
      // Only undo while the board is unchanged, so later edits are never lost silently.
      if (this.board() !== replaced) {
        return false;
      }
      this.update(() => previous);
      return true;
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
    if (!from || !this.board().some((column) => column.id === toColumnId)) {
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

  removeTask(taskId: string): Undo {
    const from = this.locateTask(taskId);
    if (!from) {
      return () => false;
    }
    const columnId = from.column.id;
    const task = from.column.tasks[from.index];
    this.updateColumn(columnId, (tasks) => tasks.filter((t) => t.id !== taskId));
    return () => {
      // The task's column may have been deleted in the meantime.
      if (this.locateTask(taskId) || !this.board().some((column) => column.id === columnId)) {
        return false;
      }
      this.updateColumn(columnId, (tasks) => insert(tasks, task, from.index));
      return true;
    };
  }

  private locateTask(taskId: string): { column: KanbanColumn; index: number } | null {
    for (const column of this.board()) {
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
  ): void {
    this.update((board) =>
      board.map((column) =>
        column.id === columnId ? { ...column, tasks: fn(column.tasks) } : column,
      ),
    );
  }

  private update(fn: (board: KanbanBoard) => KanbanBoard): void {
    this.board.update(fn);
    writeBoard(this.board());
  }
}

function readBoard(): KanbanBoard | null {
  try {
    return parseBoard(JSON.parse(localStorage.getItem(KANBAN_STORAGE_KEY) ?? 'null'));
  } catch {
    return null;
  }
}

function writeBoard(board: KanbanBoard): void {
  try {
    localStorage.setItem(KANBAN_STORAGE_KEY, JSON.stringify(board));
  } catch {
    // Storage can be unavailable (private mode, quota); the board then lasts for this session only.
  }
}

import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import {
  afterNextRender,
  Component,
  computed,
  Directive,
  DOCUMENT,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router, RouterLink } from '@angular/router';

import { BoardActions } from './board-dialogs';
import { BoardListStore } from './board-list-store';
import { KanbanColumn, KanbanTask, parseBoardFile, serializeBoard } from './kanban-board';
import { KanbanStore, Undo } from './kanban-store';
import { KanbanSyncStatus } from './sync-status';
import { TaskDialog, TaskDialogData, TaskDialogResult } from './task-dialog';

/** Focuses and selects an input once it has rendered. */
@Directive({ selector: 'input[kanbanAutoSelect]' })
export class AutoSelect {
  constructor() {
    const input = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
    afterNextRender(() => {
      input.focus();
      input.select();
    });
  }
}

@Component({
  imports: [
    AutoSelect,
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    KanbanSyncStatus,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    RouterLink,
  ],
  selector: 'app-kanban',
  styleUrl: './kanban.scss',
  templateUrl: './kanban.html',
})
export class Kanban implements OnInit {
  /** The board to show. Read once: show another board with a new component. */
  readonly boardId = input.required<string>();

  private readonly injector = inject(Injector);
  private readonly boardList = inject(BoardListStore);
  protected readonly boardActions = inject(BoardActions);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly document = inject(DOCUMENT);

  /**
   * @internal The board's columns and tasks, synced while this component exists. Created once
   * the board id is known. Exposed for tests.
   */
  store!: KanbanStore;

  /** The board's name and id, from the list of boards. */
  protected readonly board = computed(() => this.boardList.find(this.boardId()));

  /** The column whose name is being edited inline. */
  protected readonly renamingId = signal<string | null>(null);

  /** Every task list is connected to every other, so tasks can be dropped in any column. */
  protected readonly taskListIds = computed(() => this.store.columns().map((c) => taskListId(c)));

  /** Long-press on touch screens, so a swipe over a card still scrolls the board. */
  protected readonly dragStartDelay = { touch: 250, mouse: 0 };

  protected readonly taskListId = taskListId;

  ngOnInit(): void {
    this.store = runInInjectionContext(this.injector, () => new KanbanStore(this.boardId()));
  }

  /** Asks before deleting the board, then goes back to the list of boards. */
  protected deleteBoard(): void {
    const board = this.board();
    if (board) {
      this.boardActions.deleteBoard(board, () => void this.router.navigate(['/kanban']));
    }
  }

  /** Downloads the board as a JSON file named after the board and today's date. */
  protected exportBoard(): void {
    const blob = new Blob([serializeBoard(this.store.boardState())], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = this.document.createElement('a');
    link.href = url;
    const name = slug(this.board()?.name ?? '') || 'board';
    link.download = `kanban-${name}-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    // Revoke after the click has started the download.
    setTimeout(() => URL.revokeObjectURL(url));
  }

  /**
   * Merges the board in the chosen file into this one: new columns and tasks are added, and
   * where both have a copy, the most recently updated wins. The import can be undone.
   */
  protected async importBoard(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    // Clear the input so choosing the same file again still fires `change`.
    input.value = '';
    if (!file) {
      return;
    }
    const board = parseBoardFile(await file.text());
    if (!board) {
      this.snackBar.open(`"${file.name}" is not a kanban board file.`, 'Dismiss', {
        duration: 6000,
      });
      return;
    }
    this.renamingId.set(null);
    const { columns, tasks, removed, undo } = this.store.mergeBoard(board);
    if (columns + tasks + removed === 0) {
      this.snackBar.open(`The board already has everything in "${file.name}".`, 'Dismiss', {
        duration: 6000,
      });
      return;
    }
    const changes = [plural(columns, 'column'), plural(tasks, 'task')].filter(Boolean);
    const deletions = plural(removed, 'deletion');
    const message = changes.length
      ? `Imported ${changes.join(' and ')}${deletions ? ` and ${deletions}` : ''}`
      : `Imported ${deletions}`;
    this.offerUndo(`${message} from "${file.name}"`, undo);
  }

  protected addColumn(): void {
    const column = this.store.addColumn('New column');
    this.renamingId.set(column.id);
  }

  protected startRename(column: KanbanColumn): void {
    this.renamingId.set(column.id);
  }

  /** Saves the name typed into the inline field. An empty name keeps the old one. */
  protected commitRename(column: KanbanColumn, value: string): void {
    // Enter commits and removes the field, which then blurs and would commit again.
    if (this.renamingId() !== column.id) {
      return;
    }
    this.renamingId.set(null);
    const name = value.trim();
    if (name && name !== column.name) {
      this.store.renameColumn(column.id, name);
    }
  }

  protected cancelRename(): void {
    this.renamingId.set(null);
  }

  protected deleteColumn(column: KanbanColumn): void {
    const count = column.tasks.length;
    const tasks = count === 0 ? '' : ` and ${count} ${count === 1 ? 'task' : 'tasks'}`;
    this.offerUndo(`Deleted "${column.name}"${tasks}`, this.store.removeColumn(column.id));
  }

  protected clearColumn(column: KanbanColumn): void {
    const count = column.tasks.length;
    this.offerUndo(
      `Cleared ${count} ${count === 1 ? 'task' : 'tasks'} from "${column.name}"`,
      this.store.clearColumn(column.id),
    );
  }

  protected dropColumn(event: CdkDragDrop<unknown>): void {
    this.store.moveColumn(event.previousIndex, event.currentIndex);
  }

  protected dropTask(event: CdkDragDrop<KanbanColumn, KanbanColumn, KanbanTask>): void {
    this.store.moveTask(event.item.data.id, event.container.data.id, event.currentIndex);
  }

  protected addTask(column: KanbanColumn): void {
    this.openTaskDialog(column, null, ({ title, description }) =>
      this.store.addTask(column.id, { title, description }),
    );
  }

  /** Saves the edits and, if another column was chosen, moves the task to the end of it. */
  protected editTask(column: KanbanColumn, task: KanbanTask): void {
    this.openTaskDialog(column, task, ({ title, description, columnId }) => {
      this.store.updateTask(task.id, { title, description });
      if (columnId !== column.id) {
        const target = this.store.columns().find((c) => c.id === columnId);
        this.store.moveTask(task.id, columnId, target?.tasks.length ?? 0);
      }
    });
  }

  protected deleteTask(task: KanbanTask): void {
    this.offerUndo(`Deleted "${task.title}"`, this.store.removeTask(task.id));
  }

  private openTaskDialog(
    column: KanbanColumn,
    task: KanbanTask | null,
    save: (result: TaskDialogResult) => void,
  ): void {
    const data: TaskDialogData = { column, columns: this.store.columns(), task };
    this.dialog
      .open<TaskDialog, TaskDialogData, TaskDialogResult>(TaskDialog, { data, width: '480px' })
      .afterClosed()
      .subscribe((result) => result && save(result));
  }

  private offerUndo(message: string, undo: Undo): void {
    this.snackBar
      .open(message, 'Undo', { duration: 6000 })
      .onAction()
      .subscribe(() => undo());
  }
}

function taskListId(column: KanbanColumn): string {
  return `kanban-tasks-${column.id}`;
}

/** `3 tasks`, `1 task`, or an empty string for zero. */
function plural(count: number, noun: string): string {
  return count === 0 ? '' : `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** `My first board!` → `my-first-board`, for file names. */
function slug(name: string): string {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

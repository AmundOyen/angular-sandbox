import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import {
  afterNextRender,
  Component,
  computed,
  Directive,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';

import { KanbanColumn, KanbanTask } from './kanban-board';
import { KanbanStore, Undo } from './kanban-store';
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
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
  ],
  selector: 'app-kanban',
  styleUrl: './kanban.scss',
  templateUrl: './kanban.html',
})
export class Kanban {
  protected readonly store = inject(KanbanStore);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  /** The column whose name is being edited inline. */
  protected readonly renamingId = signal<string | null>(null);

  /** Every task list is connected to every other, so tasks can be dropped in any column. */
  protected readonly taskListIds = computed(() => this.store.columns().map((c) => taskListId(c)));

  /** Long-press on touch screens, so a swipe over a card still scrolls the board. */
  protected readonly dragStartDelay = { touch: 250, mouse: 0 };

  protected readonly taskListId = taskListId;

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

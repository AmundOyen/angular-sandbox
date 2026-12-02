import { Component, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { KanbanColumn, NEVER_UPDATED, TaskContent } from './kanban-board';

export interface TaskDialogData {
  /** The column the task is (or will be) in. */
  readonly column: KanbanColumn;
  /** All columns, offered as move targets when editing a task. */
  readonly columns: readonly KanbanColumn[];
  /** The task to edit, or `null` to add a new one. */
  readonly task: (TaskContent & { readonly updatedAt?: string }) | null;
}

export interface TaskDialogResult extends TaskContent {
  /** The column the task should be in; differs from `data.column` when it is moved. */
  readonly columnId: string;
}

/**
 * Dialog for adding or editing a task's title and description. When editing, it also lets the
 * task be moved to another column, so tasks can be moved without drag and drop.
 */
@Component({
  selector: 'kanban-task-dialog',
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.task ? 'Edit task' : 'Add task to ' + data.column.name }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()">
      <mat-dialog-content>
        <mat-form-field appearance="outline">
          <mat-label>Title</mat-label>
          <input matInput formControlName="title" required cdkFocusInitial autocomplete="off" />
          @if (form.controls.title.invalid) {
            <mat-error>Enter a title</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Description</mat-label>
          <textarea
            matInput
            formControlName="description"
            rows="4"
            (keydown.control.enter)="save()"
            (keydown.meta.enter)="save()"
          ></textarea>
          <mat-hint>Optional</mat-hint>
        </mat-form-field>
        @if (data.task && data.columns.length > 1) {
          <mat-form-field appearance="outline">
            <mat-label>Column</mat-label>
            <select matNativeControl formControlName="columnId">
              @for (column of data.columns; track column.id) {
                <option [value]="column.id">{{ column.name }}</option>
              }
            </select>
            @if (form.controls.columnId.value !== data.column.id) {
              <mat-hint>Moves the task to the end of this column</mat-hint>
            }
          </mat-form-field>
        }
        @if (lastUpdated; as updated) {
          <p class="updated">
            Last updated <time [attr.datetime]="updated.iso">{{ updated.label }}</time>
          </p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button matButton type="button" mat-dialog-close>Cancel</button>
        <button matButton="filled" type="submit">{{ data.task ? 'Save' : 'Add' }}</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    mat-dialog-content {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    mat-form-field {
      width: 100%;
    }

    .updated {
      margin: 0;
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
    }
  `,
})
export class TaskDialog {
  protected readonly data = inject<TaskDialogData>(MAT_DIALOG_DATA);

  /**
   * When an edited task was last updated, in the browser's locale. Formatted with `Intl` rather
   * than `DatePipe`, which pulls more of `@angular/common` into the initial bundle.
   */
  protected readonly lastUpdated = formatUpdatedAt(this.data.task?.updatedAt);
  private readonly dialogRef = inject<MatDialogRef<TaskDialog, TaskDialogResult>>(MatDialogRef);

  /** @internal Exposed for tests. */
  readonly form = new FormGroup({
    title: new FormControl(this.data.task?.title ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/)],
    }),
    description: new FormControl(this.data.task?.description ?? '', { nonNullable: true }),
    columnId: new FormControl(this.data.column.id, { nonNullable: true }),
  });

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { title, description, columnId } = this.form.getRawValue();
    this.dialogRef.close({ title: title.trim(), description: description.trim(), columnId });
  }
}

function formatUpdatedAt(iso: string | undefined): { iso: string; label: string } | null {
  if (!iso || iso === NEVER_UPDATED) {
    return null;
  }
  const label = new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
  return { iso, label };
}

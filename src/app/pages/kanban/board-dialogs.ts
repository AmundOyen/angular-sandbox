import { Component, inject, Injectable } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { filter } from 'rxjs';

import { KanbanBoardInfo } from './board-list';
import { BoardListStore } from './board-list-store';

export interface BoardNameDialogData {
  /** The name to start from, or `null` for a new board. */
  readonly name: string | null;
}

/** Asks for the name of a new board, or a new name for a board. Closes with the trimmed name. */
@Component({
  selector: 'kanban-board-name-dialog',
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.name === null ? 'New board' : 'Rename board' }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()">
      <mat-dialog-content>
        <mat-form-field appearance="outline">
          <mat-label>Name</mat-label>
          <input matInput formControlName="name" required cdkFocusInitial autocomplete="off" />
          @if (form.controls.name.invalid) {
            <mat-error>Enter a name</mat-error>
          }
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button matButton type="button" mat-dialog-close>Cancel</button>
        <button matButton="filled" type="submit">
          {{ data.name === null ? 'Create' : 'Save' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    mat-form-field {
      width: 100%;
    }
  `,
})
export class BoardNameDialog {
  protected readonly data = inject<BoardNameDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<BoardNameDialog, string>>(MatDialogRef);

  /** @internal Exposed for tests. */
  readonly form = new FormGroup({
    name: new FormControl(this.data.name ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/)],
    }),
  });

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.dialogRef.close(this.form.controls.name.value.trim());
  }
}

export interface DeleteBoardDialogData {
  readonly name: string;
}

/** Asks before a board is deleted. Closes with `true` to delete it. */
@Component({
  selector: 'kanban-delete-board-dialog',
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title>Delete "{{ data.name }}"?</h2>
    <mat-dialog-content>
      The board and all its columns and tasks are deleted on all your devices. This can't be undone.
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton mat-dialog-close cdkFocusInitial>Cancel</button>
      <button matButton="filled" class="confirm-delete" [mat-dialog-close]="true">Delete</button>
    </mat-dialog-actions>
  `,
  styles: `
    .confirm-delete {
      --mat-button-filled-container-color: var(--mat-sys-error);
      --mat-button-filled-label-text-color: var(--mat-sys-on-error);
    }
  `,
})
export class DeleteBoardDialog {
  protected readonly data = inject<DeleteBoardDialogData>(MAT_DIALOG_DATA);
}

/** Creating, renaming and deleting boards, with the dialogs they need. */
@Injectable({ providedIn: 'root' })
export class BoardActions {
  private readonly boardList = inject(BoardListStore);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);

  /** Asks for a name, creates the board and opens it. */
  createBoard(): void {
    this.askName(null).subscribe((name) => {
      const board = this.boardList.addBoard(name);
      void this.router.navigate(['/kanban', board.id]);
    });
  }

  renameBoard(board: KanbanBoardInfo): void {
    this.askName(board.name)
      .pipe(filter((name) => name !== board.name))
      .subscribe((name) => this.boardList.renameBoard(board.id, name));
  }

  /** Asks before deleting the board, then deletes it and calls `deleted`. */
  deleteBoard(board: KanbanBoardInfo, deleted?: () => void): void {
    this.dialog
      .open<DeleteBoardDialog, DeleteBoardDialogData, boolean>(DeleteBoardDialog, {
        data: { name: board.name },
      })
      .afterClosed()
      .pipe(filter(Boolean))
      .subscribe(() => {
        this.boardList.removeBoard(board.id);
        this.snackBar.open(`Deleted "${board.name}"`, 'Dismiss', { duration: 6000 });
        deleted?.();
      });
  }

  private askName(name: string | null) {
    return this.dialog
      .open<BoardNameDialog, BoardNameDialogData, string>(BoardNameDialog, {
        data: { name },
        width: '400px',
      })
      .afterClosed()
      .pipe(filter((result): result is string => !!result));
  }
}

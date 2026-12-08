import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';

import { BoardActions } from './board-dialogs';
import { BoardListStore } from './board-list-store';
import { KanbanSyncStatus } from './sync-status';

/** The list of the user's boards, at `/kanban`. Each board opens at its own URL. */
@Component({
  selector: 'app-kanban-board-list',
  imports: [
    KanbanSyncStatus,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    RouterLink,
  ],
  styleUrl: './board-list-page.scss',
  templateUrl: './board-list-page.html',
})
export class KanbanBoardList {
  protected readonly boardList = inject(BoardListStore);
  protected readonly actions = inject(BoardActions);
}

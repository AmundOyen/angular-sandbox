import { Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { BoardListStore } from './board-list-store';
import { Kanban } from './kanban';

/**
 * The page of one board, at `/kanban/:boardId`. Shows the board once the list of boards has it,
 * and says so when there is no such board, e.g. after it was deleted on another device.
 */
@Component({
  selector: 'app-kanban-board-page',
  imports: [Kanban, MatButtonModule, MatIconModule, RouterLink],
  template: `
    @if (board()) {
      <!-- Keyed by id, so another board gets its own component and store. -->
      @for (id of [boardId()]; track id) {
        <app-kanban [boardId]="id" />
      }
    } @else if (boardList.syncStatus() === 'connecting') {
      <p class="message" role="status">Loading the board…</p>
    } @else {
      <div class="not-found">
        <h1>Board not found</h1>
        <p class="message">This board doesn't exist, or it was deleted.</p>
        <a matButton="tonal" routerLink="/kanban">
          <mat-icon>arrow_back</mat-icon>
          All boards
        </a>
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100%;
    }

    app-kanban {
      flex: 1;
    }

    h1 {
      margin: 0 0 8px;
    }

    .message {
      margin: 0 0 16px;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class KanbanBoardPage {
  protected readonly boardList = inject(BoardListStore);

  protected readonly boardId = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('boardId') ?? '')),
    { requireSync: true },
  );
  protected readonly board = computed(() => this.boardList.find(this.boardId()));

  constructor() {
    // Named after the board, which the route's title can't be, since it can be renamed.
    const title = inject(Title);
    effect(() => {
      const name = this.board()?.name;
      title.setTitle(name ? `${name} – Kanban` : 'Kanban');
    });
  }
}

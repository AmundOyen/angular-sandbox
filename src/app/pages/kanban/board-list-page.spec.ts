import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';

import { AuthService } from '../../auth/auth';
import { BoardNameDialog, DeleteBoardDialog } from './board-dialogs';
import { BoardListStore } from './board-list-store';
import { KanbanBoardList } from './board-list-page';
import { FakeKanbanCloud, provideKanbanTesting } from './testing';

describe('KanbanBoardList', () => {
  let harness: RouterTestingHarness;
  let element: HTMLElement;
  let boardList: BoardListStore;
  let dialogResult: unknown;
  let openedDialogs: { component: unknown; data: unknown }[];
  let snackBarMessages: string[];

  beforeEach(async () => {
    localStorage.clear();
    dialogResult = undefined;
    openedDialogs = [];
    snackBarMessages = [];
    TestBed.configureTestingModule({
      providers: [
        provideKanbanTesting(new FakeKanbanCloud()),
        provideRouter([
          { path: 'kanban', component: KanbanBoardList },
          { path: 'kanban/:boardId', children: [] },
        ]),
        {
          provide: MatDialog,
          useValue: {
            open: (component: unknown, config: { data: unknown }) => {
              openedDialogs.push({ component, data: config.data });
              return { afterClosed: () => of(dialogResult) };
            },
          },
        },
        {
          provide: MatSnackBar,
          useValue: { open: (message: string) => snackBarMessages.push(message) },
        },
      ],
    });
    await TestBed.inject(AuthService).init();
    boardList = TestBed.inject(BoardListStore);
    harness = await RouterTestingHarness.create('/kanban');
    element = harness.routeNativeElement!;
  });

  const boardNames = () =>
    [...element.querySelectorAll('.board-name')].map((el) => el.textContent!.trim());

  async function openMenu(index: number): Promise<void> {
    element.querySelectorAll<HTMLButtonElement>('.board-menu')[index].click();
    await harness.fixture.whenStable();
  }

  function menuItem(selector: string): HTMLButtonElement {
    return document.querySelector<HTMLButtonElement>(`.mat-mdc-menu-panel ${selector}`)!;
  }

  it('lists the boards, each linking to its own URL', () => {
    const board = boardList.addBoard('Work');
    harness.detectChanges();
    expect(boardNames()).toEqual(['My board', 'Work']);
    const links = [...element.querySelectorAll<HTMLAnchorElement>('.board-link')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/kanban/kanban',
      `/kanban/${board.id}`,
    ]);
  });

  it('creates a board with the chosen name and opens it', async () => {
    dialogResult = 'Holiday';
    element.querySelector<HTMLButtonElement>('.add-board')!.click();
    await harness.fixture.whenStable();

    expect(openedDialogs[0]).toEqual({ component: BoardNameDialog, data: { name: null } });
    const board = boardList.boards().find((b) => b.name === 'Holiday')!;
    expect(TestBed.inject(Router).url).toBe(`/kanban/${board.id}`);
  });

  it('does not create a board when the dialog is cancelled', async () => {
    element.querySelector<HTMLButtonElement>('.add-board')!.click();
    await harness.fixture.whenStable();
    expect(boardList.boards().length).toBe(1);
    expect(TestBed.inject(Router).url).toBe('/kanban');
  });

  it('renames a board from its menu', async () => {
    dialogResult = 'Personal';
    await openMenu(0);
    menuItem('.rename-board').click();
    await harness.fixture.whenStable();

    expect(openedDialogs[0].data).toEqual({ name: 'My board' });
    expect(boardNames()).toEqual(['Personal']);
  });

  it('deletes a board from its menu after confirming', async () => {
    boardList.addBoard('Work');
    harness.detectChanges();

    await openMenu(1);
    menuItem('.delete-board').click();
    await harness.fixture.whenStable();
    expect(openedDialogs[0]).toEqual({ component: DeleteBoardDialog, data: { name: 'Work' } });
    expect(boardNames()).toEqual(['My board', 'Work']);

    dialogResult = true;
    await openMenu(1);
    menuItem('.delete-board').click();
    await harness.fixture.whenStable();
    expect(boardNames()).toEqual(['My board']);
    expect(snackBarMessages).toEqual(['Deleted "Work"']);
  });

  it('says so when there are no boards', async () => {
    boardList.removeBoard('kanban');
    await harness.fixture.whenStable();
    expect(element.querySelector('.no-boards')?.textContent).toContain('No boards yet');
  });
});

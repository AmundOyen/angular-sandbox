import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';

import { AuthService } from '../../auth/auth';
import { defaultBoardList } from './board-list';
import { BoardListStore } from './board-list-store';
import { KanbanBoardPage } from './board-page';
import { Kanban } from './kanban';
import { FakeKanbanCloud, provideKanbanTesting } from './testing';

describe('KanbanBoardPage', () => {
  let cloud: FakeKanbanCloud;
  let boardList: BoardListStore;
  let dialogResult: unknown;

  beforeEach(async () => {
    localStorage.clear();
    dialogResult = undefined;
    cloud = new FakeKanbanCloud();
    TestBed.configureTestingModule({
      providers: [
        provideKanbanTesting(cloud),
        provideRouter([
          { path: 'kanban', children: [] },
          { path: 'kanban/:boardId', component: KanbanBoardPage },
        ]),
        {
          provide: MatDialog,
          useValue: { open: () => ({ afterClosed: () => of(dialogResult) }) },
        },
      ],
    });
    await TestBed.inject(AuthService).init();
    boardList = TestBed.inject(BoardListStore);
  });

  const heading = (harness: RouterTestingHarness) =>
    harness.routeNativeElement!.querySelector('h1')?.textContent?.trim();

  it('opens the board in the URL and names the page after it', async () => {
    const board = boardList.addBoard('Work');
    const harness = await RouterTestingHarness.create(`/kanban/${board.id}`);

    expect(heading(harness)).toBe('Work');
    expect(
      harness.fixture.debugElement.query((el) => el.componentInstance instanceof Kanban),
    ).toBeTruthy();
    expect(TestBed.inject(Title).getTitle()).toBe('Work – Kanban');

    boardList.renameBoard(board.id, 'Job');
    await harness.fixture.whenStable();
    expect(heading(harness)).toBe('Job');
    expect(TestBed.inject(Title).getTitle()).toBe('Job – Kanban');
  });

  it('shows each board with its own store when going from one board to another', async () => {
    const work = boardList.addBoard('Work');
    const home = boardList.addBoard('Home');
    const harness = await RouterTestingHarness.create(`/kanban/${work.id}`);
    const kanban = () =>
      harness.fixture.debugElement.query((el) => el.componentInstance instanceof Kanban)
        .componentInstance as Kanban;
    const workStore = kanban().store;
    workStore.addColumn('Work only');

    await harness.navigateByUrl(`/kanban/${home.id}`);
    expect(heading(harness)).toBe('Home');
    expect(kanban().store).not.toBe(workStore);
    expect(kanban().store.boardId).toBe(home.id);
    expect(
      kanban()
        .store.columns()
        .map((c) => c.name),
    ).not.toContain('Work only');
  });

  it('waits for the list of boards before saying a board does not exist', async () => {
    const harness = await RouterTestingHarness.create('/kanban/elsewhere');
    expect(harness.routeNativeElement!.textContent).toContain('Loading the board');

    // The board was created on another device.
    cloud.list.emit({
      boards: [
        ...boardList.boards(),
        { id: 'elsewhere', name: 'From another device', updatedAt: new Date().toISOString() },
      ],
      deleted: {},
    });
    await harness.fixture.whenStable();
    expect(heading(harness)).toBe('From another device');
  });

  it('says so when the board does not exist', async () => {
    const harness = await RouterTestingHarness.create('/kanban/missing');
    cloud.list.emit(defaultBoardList());
    await harness.fixture.whenStable();
    expect(heading(harness)).toBe('Board not found');
    expect(harness.routeNativeElement!.querySelector('a[href="/kanban"]')?.textContent).toContain(
      'All boards',
    );
  });

  it('deletes the board from its menu and goes back to the list of boards', async () => {
    const board = boardList.addBoard('Work');
    const harness = await RouterTestingHarness.create(`/kanban/${board.id}`);
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.board-menu')!.click();
    await harness.fixture.whenStable();

    dialogResult = true;
    document.querySelector<HTMLButtonElement>('.mat-mdc-menu-panel .delete-board')!.click();
    await harness.fixture.whenStable();

    expect(boardList.find(board.id)).toBeUndefined();
    expect(TestBed.inject(Router).url).toBe('/kanban');
  });
});

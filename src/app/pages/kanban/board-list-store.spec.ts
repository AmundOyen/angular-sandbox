import { TestBed } from '@angular/core/testing';

import { AuthService } from '../../auth/auth';
import { TEST_USER } from '../../auth/testing';
import { BoardListState, DEFAULT_BOARD_ID, defaultBoardList } from './board-list';
import { BoardListStore } from './board-list-store';
import { NEVER_UPDATED } from './kanban-board';
import { SAVE_DELAY_MS } from './synced-state';
import { boardListStorageKey, kanbanStorageKey } from './storage-keys';
import { FakeKanbanCloud, provideKanbanTesting } from './testing';

describe('BoardListStore', () => {
  let cloud: FakeKanbanCloud;

  beforeEach(async () => {
    localStorage.clear();
    cloud = new FakeKanbanCloud();
    TestBed.configureTestingModule({ providers: provideKanbanTesting(cloud) });
    await TestBed.inject(AuthService).init();
  });

  const create = () => TestBed.inject(BoardListStore);
  const names = (store: BoardListStore) => store.boards().map((board) => board.name);
  const cached = (): unknown =>
    JSON.parse(localStorage.getItem(boardListStorageKey(TEST_USER.uid)) ?? 'null');

  it('starts with the first board, which holds the board from before there were several', () => {
    const store = create();
    expect(store.boards()).toEqual(defaultBoardList().boards);
    expect(store.find(DEFAULT_BOARD_ID)?.name).toBe('My board');
  });

  it('adds, renames and caches boards', () => {
    const store = create();
    const board = store.addBoard('Groceries');
    store.renameBoard(board.id, 'Shopping');
    expect(names(store)).toEqual(['My board', 'Shopping']);
    expect(store.find(board.id)?.id).toMatch(/^[a-z0-9-]+$/);
    expect(cached()).toEqual(store.listState());
    expect(names(TestBed.runInInjectionContext(() => new BoardListStore()))).toEqual([
      'My board',
      'Shopping',
    ]);
  });

  it('deletes a board, its cached copy and its document in the cloud', async () => {
    const store = create();
    const board = store.addBoard('Old');
    localStorage.setItem(kanbanStorageKey(TEST_USER.uid, board.id), '{}');

    store.removeBoard(board.id);
    TestBed.tick();
    await Promise.resolve();

    expect(names(store)).toEqual(['My board']);
    expect(store.isDeleted(board.id)).toBe(true);
    expect(store.isDeleted(DEFAULT_BOARD_ID)).toBe(false);
    expect(localStorage.getItem(kanbanStorageKey(TEST_USER.uid, board.id))).toBeNull();
    expect(cloud.deletedBoards).toEqual([board.id]);
  });

  it('forgets the cached copy of a board deleted on another device', async () => {
    cloud.list.remote = null;
    const store = create();
    // Let it connect to the cloud.
    await new Promise((resolve) => setTimeout(resolve));
    localStorage.setItem(kanbanStorageKey(TEST_USER.uid), '{}');

    cloud.list.emit({ boards: [], deleted: { [DEFAULT_BOARD_ID]: new Date().toISOString() } });
    TestBed.tick();

    expect(store.boards()).toEqual([]);
    expect(localStorage.getItem(kanbanStorageKey(TEST_USER.uid))).toBeNull();
  });

  describe('cloud sync', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const settle = () => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);

    it('uploads the list when the cloud has none yet', async () => {
      cloud.list.remote = null;
      const store = create();
      await settle();
      expect(cloud.list.saves).toEqual([store.listState()]);
      expect(store.syncStatus()).toBe('synced');
    });

    it("replaces a new browser's list with the cloud's, without merging in the default board", async () => {
      // The first board was deleted so long ago that its deletion is forgotten.
      const remote: BoardListState = {
        boards: [{ id: 'b', name: 'Work', updatedAt: NEVER_UPDATED }],
        deleted: {},
      };
      cloud.list.remote = remote;
      const store = create();
      await settle();
      expect(store.listState()).toEqual(remote);
      expect(cloud.list.saves).toEqual([]);
      expect(store.syncStatus()).toBe('synced');
    });

    it('merges a changed list with the cloud and saves back what the cloud lacks', async () => {
      cloud.list.remote = defaultBoardList();
      const store = create();
      store.addBoard('Local');
      await settle();
      expect(cloud.list.saves.at(-1)!.boards.map((b) => b.name)).toEqual(['My board', 'Local']);

      cloud.list.emit({
        boards: [...store.boards(), { id: 'c', name: 'Remote', updatedAt: NEVER_UPDATED }],
        deleted: {},
      });
      await settle();
      expect(names(store)).toEqual(['My board', 'Local', 'Remote']);
    });
  });
});

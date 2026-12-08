import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AuthService } from '../../auth/auth';
import { TEST_USER } from '../../auth/testing';
import {
  BoardState,
  defaultBoard,
  KanbanBoard,
  move,
  NEVER_UPDATED,
  parseBoardFile,
  TOMBSTONE_RETENTION_MS,
  parseBoardState,
  serializeBoard,
} from './kanban-board';
import { DEFAULT_BOARD_ID } from './board-list';
import { BoardListStore } from './board-list-store';
import { KanbanStore, SAVE_DELAY_MS } from './kanban-store';
import { kanbanStorageKey, LEGACY_KANBAN_STORAGE_KEY } from './storage-keys';
import { FakeKanbanCloud, provideKanbanTesting } from './testing';

/** A deletion time that is recent whenever the tests run. */
const recent = () => new Date().toISOString();
/** A deletion time just older than the retention period. */
const expired = () => new Date(Date.now() - TOMBSTONE_RETENTION_MS - 60_000).toISOString();

describe('KanbanStore', () => {
  let cloud: FakeKanbanCloud;

  beforeEach(async () => {
    localStorage.clear();
    cloud = new FakeKanbanCloud();
    TestBed.configureTestingModule({ providers: provideKanbanTesting(cloud) });
    await TestBed.inject(AuthService).init();
  });

  function create(boardId = DEFAULT_BOARD_ID): KanbanStore {
    return TestBed.runInInjectionContext(() => new KanbanStore(boardId));
  }

  function names(store: KanbanStore): string[] {
    return store.columns().map((column) => column.name);
  }

  function titles(store: KanbanStore, columnIndex: number): string[] {
    return store.columns()[columnIndex].tasks.map((task) => task.title);
  }

  function saved(): BoardState | null {
    return parseBoardState(
      JSON.parse(localStorage.getItem(kanbanStorageKey(TEST_USER.uid)) ?? 'null'),
    );
  }

  const defaultState = (): BoardState => ({ columns: defaultBoard(), deleted: {} });

  it('starts with To do, In progress and Done', () => {
    expect(names(create())).toEqual(['To do', 'In progress', 'Done']);
  });

  it('starts with the same column ids in every browser, so fresh boards merge cleanly', () => {
    const store = create();
    const result = store.mergeBoard(defaultState());
    expect(result.changed).toBe(false);
    expect(names(store)).toEqual(['To do', 'In progress', 'Done']);
  });

  it("restores the user's board from local storage", () => {
    const state: BoardState = {
      columns: [{ id: 'a', name: 'Backlog', updatedAt: NEVER_UPDATED, tasks: [] }],
      deleted: { gone: recent() },
    };
    localStorage.setItem(kanbanStorageKey(TEST_USER.uid), JSON.stringify(state));
    expect(create().boardState()).toEqual(state);
  });

  it('drops old deletions when loading the board', () => {
    const state: BoardState = { columns: [], deleted: { old: expired(), kept: recent() } };
    localStorage.setItem(kanbanStorageKey(TEST_USER.uid), JSON.stringify(state));
    expect(Object.keys(create().boardState().deleted)).toEqual(['kept']);
  });

  it('drops old deletions with the next change', () => {
    const store = create();
    store.mergeBoard({ columns: [], deleted: { soon: recent() } });
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + TOMBSTONE_RETENTION_MS + 60_000 });
    try {
      store.addColumn('Later');
      expect(store.boardState().deleted).toEqual({});
    } finally {
      vi.useRealTimers();
    }
  });

  it('moves the board saved before sign-in to the first user', () => {
    localStorage.setItem(
      LEGACY_KANBAN_STORAGE_KEY,
      JSON.stringify([
        { id: 'a', name: 'Backlog', tasks: [{ id: 't', title: 'Write tests', description: '' }] },
      ]),
    );
    const store = create();
    expect(names(store)).toEqual(['Backlog']);
    expect(titles(store, 0)).toEqual(['Write tests']);
    expect(localStorage.getItem(LEGACY_KANBAN_STORAGE_KEY)).toBeNull();
    expect(saved()?.columns.map((c) => c.name)).toEqual(['Backlog']);
  });

  it("does not use another user's board", () => {
    localStorage.setItem(
      kanbanStorageKey('someone-else'),
      JSON.stringify({ columns: [], deleted: {} }),
    );
    expect(names(create())).toEqual(['To do', 'In progress', 'Done']);
  });

  it('keeps each board under its own storage key', () => {
    create().addColumn('First board');
    const other = create('other');
    expect(names(other)).toEqual(['To do', 'In progress', 'Done']);
    other.addColumn('Other board');

    expect(names(create())).toContain('First board');
    expect(names(create())).not.toContain('Other board');
    expect(names(create('other'))).toContain('Other board');
  });

  it('moves the board saved before sign-in only to the first board', () => {
    localStorage.setItem(LEGACY_KANBAN_STORAGE_KEY, JSON.stringify([]));
    expect(names(create('other'))).toEqual(['To do', 'In progress', 'Done']);
    expect(localStorage.getItem(LEGACY_KANBAN_STORAGE_KEY)).not.toBeNull();
  });

  it('falls back to the default board when storage is invalid', () => {
    localStorage.setItem(kanbanStorageKey(TEST_USER.uid), JSON.stringify([{ id: 1, name: 'Bad' }]));
    expect(names(create())).toEqual(['To do', 'In progress', 'Done']);
  });

  it('adds, renames and moves columns and saves each change', () => {
    const store = create();
    const column = store.addColumn('Review');
    store.renameColumn(column.id, 'Code review');
    store.moveColumn(3, 2);

    expect(names(store)).toEqual(['To do', 'In progress', 'Code review', 'Done']);
    expect(saved()?.columns.map((c) => c.name)).toEqual(names(store));
  });

  it('removes a column with its tasks, records the deletions, and can undo it', () => {
    const store = create();
    const [, inProgress] = store.columns();
    const task = store.addTask(inProgress.id, { title: 'Task', description: '' });

    const undo = store.removeColumn(inProgress.id);
    expect(names(store)).toEqual(['To do', 'Done']);
    expect(Object.keys(store.boardState().deleted).sort()).toEqual([inProgress.id, task.id].sort());

    expect(undo()).toBe(true);
    expect(names(store)).toEqual(['To do', 'In progress', 'Done']);
    expect(titles(store, 1)).toEqual(['Task']);
    expect(undo()).toBe(false);
  });

  it('adds and edits tasks', () => {
    const store = create();
    const todo = store.columns()[0];
    const task = store.addTask(todo.id, { title: 'First', description: '' });
    store.updateTask(task.id, { title: 'Renamed', description: 'Details' });

    expect(store.columns()[0].tasks).toEqual([
      { id: task.id, title: 'Renamed', description: 'Details', updatedAt: expect.any(String) },
    ]);
  });

  it('moves tasks within and between columns', () => {
    const store = create();
    const [todo, , done] = store.columns();
    const a = store.addTask(todo.id, { title: 'A', description: '' });
    store.addTask(todo.id, { title: 'B', description: '' });
    store.addTask(done.id, { title: 'C', description: '' });

    store.moveTask(a.id, todo.id, 1);
    expect(titles(store, 0)).toEqual(['B', 'A']);

    store.moveTask(a.id, done.id, 0);
    expect(titles(store, 0)).toEqual(['B']);
    expect(titles(store, 2)).toEqual(['A', 'C']);
  });

  it('removes a task and undoes it at its old position', () => {
    const store = create();
    const todo = store.columns()[0];
    store.addTask(todo.id, { title: 'A', description: '' });
    const b = store.addTask(todo.id, { title: 'B', description: '' });
    store.addTask(todo.id, { title: 'C', description: '' });

    const undo = store.removeTask(b.id);
    expect(store.boardState().deleted[b.id]).toBeDefined();
    expect(titles(store, 0)).toEqual(['A', 'C']);
    expect(undo()).toBe(true);
    expect(titles(store, 0)).toEqual(['A', 'B', 'C']);
  });

  it('clears a column, records the deletions, and undoes it at the top', () => {
    const store = create();
    const [todo] = store.columns();
    const a = store.addTask(todo.id, { title: 'A', description: '' });
    const b = store.addTask(todo.id, { title: 'B', description: '' });

    const undo = store.clearColumn(todo.id);
    expect(titles(store, 0)).toEqual([]);
    expect(names(store)).toEqual(['To do', 'In progress', 'Done']);
    expect(Object.keys(store.boardState().deleted).sort()).toEqual([a.id, b.id].sort());

    store.addTask(todo.id, { title: 'Added later', description: '' });
    expect(undo()).toBe(true);
    expect(titles(store, 0)).toEqual(['A', 'B', 'Added later']);
    expect(undo()).toBe(false);
  });

  it('does nothing when clearing an empty column', () => {
    const store = create();
    const before = store.boardState();
    expect(store.clearColumn(store.columns()[0].id)()).toBe(false);
    expect(store.boardState()).toBe(before);
  });

  it('cannot undo a clear once the column is gone', () => {
    const store = create();
    const [todo] = store.columns();
    store.addTask(todo.id, { title: 'A', description: '' });
    const undo = store.clearColumn(todo.id);
    store.removeColumn(todo.id);
    expect(undo()).toBe(false);
  });

  it('cannot undo a task delete once its column is gone', () => {
    const store = create();
    const todo = store.columns()[0];
    const task = store.addTask(todo.id, { title: 'A', description: '' });
    const undo = store.removeTask(task.id);
    store.removeColumn(todo.id);

    expect(undo()).toBe(false);
  });

  describe('timestamps', () => {
    const T0 = new Date('2026-12-01T10:00:00Z');
    const T1 = new Date('2026-12-01T11:00:00Z');
    const at = (date: Date) => date.toISOString();

    beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: T0 }));
    afterEach(() => vi.useRealTimers());

    it('stamps columns when they are added, renamed or moved', () => {
      const store = create();
      const [todo, inProgress, done] = store.columns();
      expect(todo.updatedAt).toBe(NEVER_UPDATED);

      vi.setSystemTime(T1);
      store.renameColumn(todo.id, 'Backlog');
      store.moveColumn(2, 1);
      const byId = new Map(store.columns().map((c) => [c.id, c.updatedAt]));
      expect(byId.get(todo.id)).toBe(at(T1));
      expect(byId.get(done.id)).toBe(at(T1));
      // Shifted by the move, but not moved itself.
      expect(byId.get(inProgress.id)).toBe(NEVER_UPDATED);
      expect(store.addColumn('New').updatedAt).toBe(at(T1));
    });

    it('stamps only the task that is added, edited or moved', () => {
      const store = create();
      const [todo, done] = [store.columns()[0], store.columns()[2]];
      const a = store.addTask(todo.id, { title: 'A', description: '' });
      const b = store.addTask(todo.id, { title: 'B', description: '' });
      expect(a.updatedAt).toBe(at(T0));

      vi.setSystemTime(T1);
      store.moveTask(a.id, todo.id, 1);
      expect(store.columns()[0].tasks.map((t) => [t.id, t.updatedAt])).toEqual([
        [b.id, at(T0)],
        [a.id, at(T1)],
      ]);

      vi.setSystemTime(new Date('2026-12-01T12:00:00Z'));
      store.moveTask(b.id, done.id, 0);
      expect(store.columns()[2].tasks[0].updatedAt).toBe('2026-12-01T12:00:00.000Z');
      store.updateTask(a.id, { title: 'A2', description: '' });
      expect(store.columns()[0].tasks[0].updatedAt).toBe('2026-12-01T12:00:00.000Z');
    });

    it('does not stamp the column when its tasks change', () => {
      const store = create();
      const todo = store.columns()[0];
      vi.setSystemTime(T1);
      store.addTask(todo.id, { title: 'A', description: '' });
      expect(store.columns()[0].updatedAt).toBe(NEVER_UPDATED);
    });

    it('records deletions at the time of the delete, and restamps what undo restores', () => {
      const store = create();
      const task = store.addTask(store.columns()[0].id, { title: 'A', description: '' });
      vi.setSystemTime(T1);
      const undo = store.removeTask(task.id);
      expect(store.boardState().deleted[task.id]).toBe(at(T1));

      vi.setSystemTime(new Date('2026-12-01T12:00:00Z'));
      undo();
      // Newer than the deletion, so it also wins on devices that already have the deletion.
      expect(store.columns()[0].tasks[0].updatedAt).toBe('2026-12-01T12:00:00.000Z');
    });

    it('restamps the tasks an undone clear restores', () => {
      const store = create();
      const [todo] = store.columns();
      store.addTask(todo.id, { title: 'A', description: '' });
      vi.setSystemTime(T1);
      const undo = store.clearColumn(todo.id);

      vi.setSystemTime(new Date('2026-12-01T12:00:00Z'));
      undo();
      expect(store.columns()[0].tasks[0].updatedAt).toBe('2026-12-01T12:00:00.000Z');
    });
  });

  it('merges an imported board and undoes the merge everywhere', () => {
    const store = create();
    const result = store.mergeBoard({
      columns: [{ id: 'x', name: 'Imported', updatedAt: NEVER_UPDATED, tasks: [] }],
      deleted: {},
    });
    expect(result.columns).toBe(1);
    expect(names(store)).toEqual(['Imported', 'To do', 'In progress', 'Done']);

    expect(result.undo()).toBe(true);
    expect(names(store)).toEqual(['To do', 'In progress', 'Done']);
    // Recorded as deleted, so the import is also undone on devices that already synced it.
    expect(store.boardState().deleted['x']).toBeDefined();
    expect(store.columns().every((c) => c.updatedAt !== NEVER_UPDATED)).toBe(true);
  });

  it('merges deletions from an imported board', () => {
    const store = create();
    const [todo] = store.columns();
    const result = store.mergeBoard({
      columns: [],
      deleted: { [todo.id]: recent() },
    });
    expect(result.removed).toBe(1);
    expect(names(store)).toEqual(['In progress', 'Done']);
  });

  it('does not undo an import after later edits', () => {
    const store = create();
    const { undo } = store.mergeBoard({
      columns: [{ id: 'x', name: 'Imported', updatedAt: NEVER_UPDATED, tasks: [] }],
      deleted: {},
    });
    store.renameColumn('x', 'Edited');

    expect(undo()).toBe(false);
    expect(names(store)[0]).toBe('Edited');
  });

  describe('cloud sync', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const settle = () => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);

    it('is connecting until the cloud answers', async () => {
      const store = create();
      await settle();
      expect(store.syncStatus()).toBe('connecting');
    });

    it('uploads the board when the cloud has none yet', async () => {
      cloud.board().remote = null;
      const store = create();
      await settle();
      expect(cloud.board().saves.length).toBe(1);
      expect(cloud.board().saves[0]).toEqual(store.boardState());
      expect(store.syncStatus()).toBe('synced');
    });

    it('takes the board from the cloud without saving it back when nothing is newer here', async () => {
      const [todo, ...rest] = defaultBoard();
      cloud.board().remote = {
        columns: [
          {
            ...todo,
            tasks: [
              { id: 't', title: 'From the cloud', description: '', updatedAt: NEVER_UPDATED },
            ],
          },
          ...rest,
        ],
        deleted: {},
      };
      const store = create();
      await settle();
      expect(titles(store, 0)).toEqual(['From the cloud']);
      expect(cloud.board().saves).toEqual([]);
      expect(store.syncStatus()).toBe('synced');
    });

    it('saves quick edits together after a short delay', async () => {
      cloud.board().remote = defaultState();
      const store = create();
      await settle();

      store.addColumn('A');
      store.addColumn('B');
      expect(store.syncStatus()).toBe('saving');
      expect(cloud.board().saves).toEqual([]);

      await settle();
      expect(cloud.board().saves.length).toBe(1);
      expect(cloud.board().saves[0].columns.map((c) => c.name)).toContain('B');
      expect(store.syncStatus()).toBe('synced');
    });

    it('applies changes and deletions from another device', async () => {
      cloud.board().remote = defaultState();
      const store = create();
      await settle();
      const [todo] = store.columns();

      cloud.board().emit({
        columns: store.columns().slice(1),
        deleted: { [todo.id]: recent() },
      });
      await settle();
      expect(names(store)).toEqual(['In progress', 'Done']);
      expect(cloud.board().saves).toEqual([]);
    });

    it('saves back local changes the other device does not have', async () => {
      cloud.board().remote = defaultState();
      const store = create();
      await settle();
      store.addColumn('Local');
      // Another device saves before this one does.
      const other = recent();
      cloud.board().emit({ columns: [...defaultBoard()], deleted: { other } });
      await settle();

      const last = cloud.board().saves.at(-1)!;
      expect(last.columns.map((c) => c.name)).toContain('Local');
      expect(last.deleted).toEqual({ other });
    });

    it('does not take or save back old deletions from the cloud', async () => {
      cloud.board().remote = { columns: [...defaultBoard()], deleted: { old: expired() } };
      const store = create();
      await settle();
      expect(store.boardState().deleted).toEqual({});
      // Nothing is newer here, so nothing is saved: the devices don't keep overwriting each other.
      expect(cloud.board().saves).toEqual([]);
      expect(store.syncStatus()).toBe('synced');

      store.addColumn('Local');
      await settle();
      expect(cloud.board().saves.at(-1)!.deleted).toEqual({});
    });

    it('reports errors, keeps working locally, and retries on the next change', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      cloud.board().remote = defaultState();
      cloud.board().saveError = new Error('permission-denied');
      const store = create();
      await settle();

      store.addColumn('A');
      await settle();
      expect(store.syncStatus()).toBe('error');
      expect(names(store)).toContain('A');

      cloud.board().saveError = null;
      store.addColumn('B');
      await settle();
      expect(store.syncStatus()).toBe('synced');
      expect(
        cloud
          .board()
          .saves.at(-1)!
          .columns.map((c) => c.name),
      ).toEqual(expect.arrayContaining(['A', 'B']));
    });

    it('syncs each board with its own document', async () => {
      cloud.board('other').remote = null;
      const store = create('other');
      await settle();
      store.addColumn('Other');
      await settle();
      expect(
        cloud
          .board('other')
          .saves.at(-1)!
          .columns.map((c) => c.name),
      ).toContain('Other');
      expect(cloud.board().saves).toEqual([]);
    });

    it('saves a pending change when the store is destroyed', async () => {
      cloud.board('other').remote = null;
      const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
      const store = runInInjectionContext(injector, () => new KanbanStore('other'));
      await settle();
      store.addColumn('Last change');
      injector.destroy();
      await vi.advanceTimersByTimeAsync(0);
      expect(
        cloud
          .board('other')
          .saves.at(-1)!
          .columns.map((c) => c.name),
      ).toContain('Last change');
    });

    it('stops saving a board once it is deleted', async () => {
      cloud.list.remote = null;
      const boardList = TestBed.inject(BoardListStore);
      const board = boardList.addBoard('Doomed');
      cloud.board(board.id).remote = null;
      const store = create(board.id);
      await settle();
      const saves = cloud.board(board.id).saves.length;

      store.addColumn('Unsaved');
      boardList.removeBoard(board.id);
      await settle();
      expect(cloud.board(board.id).saves.length).toBe(saves);
      expect(cloud.deletedBoards).toEqual([board.id]);
    });

    it('reports a failed connection', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const store = create();
      await settle();
      cloud.board().fail(new Error('offline'));
      expect(store.syncStatus()).toBe('error');
    });
  });
});

describe('move', () => {
  it('moves an item and clamps the target index', () => {
    expect(move(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(move(['a', 'b', 'c'], 2, -5)).toEqual(['c', 'a', 'b']);
    expect(move(['a', 'b'], 5, 0)).toEqual(['a', 'b']);
  });
});

describe('board files', () => {
  const updatedAt = '2026-12-01T10:00:00.000Z';
  const board: KanbanBoard = [
    {
      id: 'a',
      name: 'To do',
      updatedAt,
      tasks: [{ id: 't', title: 'Task', description: 'Details', updatedAt }],
    },
    { id: 'b', name: 'Done', updatedAt, tasks: [] },
  ];

  it('round-trips a board through an exported file', () => {
    const state = { columns: board, deleted: { gone: updatedAt } };
    const text = serializeBoard(state, new Date('2026-12-02T10:00:00Z'));
    expect(JSON.parse(text)).toEqual({
      format: 'angular-sandbox.kanban',
      version: 1,
      exportedAt: '2026-12-02T10:00:00.000Z',
      ...state,
    });
    expect(parseBoardFile(text)).toEqual(state);
  });

  it('keeps ids, and defaults missing timestamps to the oldest possible', () => {
    // As saved before timestamps existed.
    const legacy = [
      { id: 'a', name: 'To do', tasks: [{ id: 't', title: 'Task', description: 'Details' }] },
    ];
    const imported = parseBoardFile(JSON.stringify(legacy))!.columns;
    expect(imported[0].id).toBe('a');
    expect(imported[0].updatedAt).toBe(NEVER_UPDATED);
    expect(imported[0].tasks[0]).toEqual({
      id: 't',
      title: 'Task',
      description: 'Details',
      updatedAt: NEVER_UPDATED,
    });
  });

  it('accepts a bare array of columns', () => {
    expect(parseBoardFile(JSON.stringify(board))).toEqual({ columns: board, deleted: {} });
  });

  it.each([
    ['invalid JSON', '{'],
    ['another format', JSON.stringify({ format: 'other', version: 1, columns: board })],
    [
      'a newer version',
      JSON.stringify({ format: 'angular-sandbox.kanban', version: 2, columns: board }),
    ],
    ['malformed columns', JSON.stringify([{ id: 'a', name: 'No tasks' }])],
    ['null', 'null'],
    ['repeated column ids', JSON.stringify([board[1], board[1]])],
    ['repeated task ids', JSON.stringify([board[0], { ...board[1], tasks: board[0].tasks }])],
  ])('rejects %s', (_, text) => {
    expect(parseBoardFile(text)).toBeNull();
  });
});

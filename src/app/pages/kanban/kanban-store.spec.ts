import { TestBed } from '@angular/core/testing';

import {
  defaultBoard,
  KanbanBoard,
  move,
  NEVER_UPDATED,
  parseBoard,
  parseBoardFile,
  serializeBoard,
} from './kanban-board';
import { KANBAN_STORAGE_KEY, KanbanStore } from './kanban-store';

describe('KanbanStore', () => {
  beforeEach(() => localStorage.clear());

  function create(): KanbanStore {
    return TestBed.inject(KanbanStore);
  }

  function names(store: KanbanStore): string[] {
    return store.columns().map((column) => column.name);
  }

  function titles(store: KanbanStore, columnIndex: number): string[] {
    return store.columns()[columnIndex].tasks.map((task) => task.title);
  }

  function saved(): unknown {
    return JSON.parse(localStorage.getItem(KANBAN_STORAGE_KEY) ?? 'null');
  }

  it('starts with To do, In progress and Done', () => {
    expect(names(create())).toEqual(['To do', 'In progress', 'Done']);
  });

  it('starts with the same column ids in every browser, so fresh boards merge cleanly', () => {
    const store = create();
    const result = store.mergeBoard(defaultBoard());
    expect(result.columns).toBe(0);
    expect(names(store)).toEqual(['To do', 'In progress', 'Done']);
  });

  it('restores the board from local storage', () => {
    localStorage.setItem(
      KANBAN_STORAGE_KEY,
      JSON.stringify([
        { id: 'a', name: 'Backlog', tasks: [{ id: 't', title: 'Write tests', description: '' }] },
      ]),
    );
    const store = create();
    expect(names(store)).toEqual(['Backlog']);
    expect(titles(store, 0)).toEqual(['Write tests']);
  });

  it('falls back to the default board when storage is invalid', () => {
    localStorage.setItem(KANBAN_STORAGE_KEY, JSON.stringify([{ id: 1, name: 'Bad' }]));
    expect(names(create())).toEqual(['To do', 'In progress', 'Done']);
  });

  it('adds, renames and moves columns and saves each change', () => {
    const store = create();
    const column = store.addColumn('Review');
    store.renameColumn(column.id, 'Code review');
    store.moveColumn(3, 2);

    expect(names(store)).toEqual(['To do', 'In progress', 'Code review', 'Done']);
    expect(parseBoard(saved())?.map((c) => c.name)).toEqual(names(store));
  });

  it('removes a column with its tasks and can undo it', () => {
    const store = create();
    const [, inProgress] = store.columns();
    store.addTask(inProgress.id, { title: 'Task', description: '' });

    const undo = store.removeColumn(inProgress.id);
    expect(names(store)).toEqual(['To do', 'Done']);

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
    expect(titles(store, 0)).toEqual(['A', 'C']);
    expect(undo()).toBe(true);
    expect(titles(store, 0)).toEqual(['A', 'B', 'C']);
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
  });

  it('merges an imported board and undoes the merge', () => {
    const store = create();
    const before = store.columns();
    const result = store.mergeBoard([
      { id: 'x', name: 'Imported', updatedAt: NEVER_UPDATED, tasks: [] },
    ]);
    expect(result.columns).toBe(1);
    expect(names(store)).toEqual(['Imported', 'To do', 'In progress', 'Done']);

    expect(result.undo()).toBe(true);
    expect(store.columns()).toBe(before);
  });

  it('replaces the board and undoes it while unchanged', () => {
    const store = create();
    const before = store.columns();
    const undo = store.replaceBoard([
      { id: 'x', name: 'Imported', updatedAt: NEVER_UPDATED, tasks: [] },
    ]);
    expect(names(store)).toEqual(['Imported']);
    expect(parseBoard(saved())?.map((c) => c.name)).toEqual(['Imported']);

    expect(undo()).toBe(true);
    expect(store.columns()).toBe(before);
  });

  it('does not undo a replaced board after later edits', () => {
    const store = create();
    const undo = store.replaceBoard([
      { id: 'x', name: 'Imported', updatedAt: NEVER_UPDATED, tasks: [] },
    ]);
    store.renameColumn('x', 'Edited');

    expect(undo()).toBe(false);
    expect(names(store)).toEqual(['Edited']);
  });

  it('cannot undo a task delete once its column is gone', () => {
    const store = create();
    const todo = store.columns()[0];
    const task = store.addTask(todo.id, { title: 'A', description: '' });
    const undo = store.removeTask(task.id);
    store.removeColumn(todo.id);

    expect(undo()).toBe(false);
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
    const text = serializeBoard(board, new Date('2026-12-02T10:00:00Z'));
    expect(JSON.parse(text)).toEqual({
      format: 'angular-sandbox.kanban',
      version: 1,
      exportedAt: '2026-12-02T10:00:00.000Z',
      columns: board,
    });
    expect(parseBoardFile(text)).toEqual(board);
  });

  it('keeps ids, and defaults missing timestamps to the oldest possible', () => {
    // As saved before timestamps existed.
    const legacy = [
      { id: 'a', name: 'To do', tasks: [{ id: 't', title: 'Task', description: 'Details' }] },
    ];
    const imported = parseBoardFile(JSON.stringify(legacy))!;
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
    expect(parseBoardFile(JSON.stringify(board))).toEqual(board);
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

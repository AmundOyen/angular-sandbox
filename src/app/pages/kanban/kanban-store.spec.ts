import { TestBed } from '@angular/core/testing';

import { move, parseBoard, parseBoardFile, serializeBoard } from './kanban-board';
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
      { id: task.id, title: 'Renamed', description: 'Details' },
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

  it('replaces the board and undoes it while unchanged', () => {
    const store = create();
    const before = store.columns();
    const undo = store.replaceBoard([{ id: 'x', name: 'Imported', tasks: [] }]);
    expect(names(store)).toEqual(['Imported']);
    expect(parseBoard(saved())?.map((c) => c.name)).toEqual(['Imported']);

    expect(undo()).toBe(true);
    expect(store.columns()).toBe(before);
  });

  it('does not undo a replaced board after later edits', () => {
    const store = create();
    const undo = store.replaceBoard([{ id: 'x', name: 'Imported', tasks: [] }]);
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
  const board = [
    {
      id: 'a',
      name: 'To do',
      tasks: [{ id: 't', title: 'Task', description: 'Details' }],
    },
    { id: 'b', name: 'Done', tasks: [] },
  ];

  function withoutIds(value: ReturnType<typeof parseBoardFile>) {
    return value?.map(({ name, tasks }) => ({
      name,
      tasks: tasks.map(({ title, description }) => ({ title, description })),
    }));
  }

  it('round-trips a board through an exported file', () => {
    const text = serializeBoard(board, new Date('2026-12-02T10:00:00Z'));
    expect(JSON.parse(text)).toEqual({
      format: 'angular-sandbox.kanban',
      version: 1,
      exportedAt: '2026-12-02T10:00:00.000Z',
      columns: board,
    });
    expect(withoutIds(parseBoardFile(text))).toEqual(withoutIds(board));
  });

  it('gives imported columns and tasks new, unique ids', () => {
    const duplicated = [board[0], board[0]];
    const imported = parseBoardFile(JSON.stringify(duplicated))!;
    const ids = imported.flatMap((c) => [c.id, ...c.tasks.map((t) => t.id)]);
    expect(new Set(ids).size).toBe(4);
    expect(ids).not.toContain('a');
  });

  it('accepts a bare array of columns', () => {
    expect(withoutIds(parseBoardFile(JSON.stringify(board)))).toEqual(withoutIds(board));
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
  ])('rejects %s', (_, text) => {
    expect(parseBoardFile(text)).toBeNull();
  });
});

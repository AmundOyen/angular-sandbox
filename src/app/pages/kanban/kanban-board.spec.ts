import {
  KanbanBoard,
  KanbanColumn,
  KanbanTask,
  mergeBoards,
  parseBoardFile,
  pruneTombstones,
  serializeBoard,
  TOMBSTONE_RETENTION_MS,
  Tombstones,
} from './kanban-board';

const OLD = '2026-12-01T10:00:00.000Z';
const NEW = '2026-12-01T11:00:00.000Z';
const NEWER = '2026-12-01T12:00:00.000Z';
/** "Now" for merges, fixed so the deletions in these tests never get old enough to be dropped. */
const NOW = Date.parse('2026-12-02T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
/** A deletion just older than the retention period. */
const EXPIRED = new Date(NOW - TOMBSTONE_RETENTION_MS - DAY).toISOString();

/** Merges boards (with optional deletions), returning the merged columns and the counts. */
function merge(
  local: KanbanBoard,
  incoming: KanbanBoard,
  deleted: { local?: Tombstones; incoming?: Tombstones } = {},
) {
  const result = mergeBoards(
    { columns: local, deleted: deleted.local ?? {} },
    { columns: incoming, deleted: deleted.incoming ?? {} },
    NOW,
  );
  return { board: result.state.columns, columns: result.columns, tasks: result.tasks, result };
}

function task(id: string, updatedAt = OLD, title = id): KanbanTask {
  return { id, title, description: '', updatedAt };
}

function column(id: string, tasks: KanbanTask[] = [], updatedAt = OLD, name = id): KanbanColumn {
  return { id, name, updatedAt, tasks };
}

/** `['todo: a, b', 'done: c']`, using names and titles so winning copies are visible. */
function summary(board: KanbanBoard): string[] {
  return board.map((c) => `${c.name}: ${c.tasks.map((t) => t.title).join(', ')}`);
}

describe('mergeBoards', () => {
  it('changes nothing when merging a board with itself', () => {
    const board = [column('todo', [task('a'), task('b')]), column('done')];
    const result = merge(board, board);
    expect(result).toEqual(expect.objectContaining({ board, columns: 0, tasks: 0 }));
    expect(result.result.changed).toBe(false);
  });

  it('keeps the newer copy of a column and a task', () => {
    const local = [column('todo', [task('a', NEW, 'local a'), task('b', OLD, 'local b')])];
    const incoming = [
      column('todo', [task('a', OLD, 'file a'), task('b', NEW, 'file b')], NEW, 'To do'),
    ];
    const result = merge(local, incoming);
    expect(summary(result.board)).toEqual(['To do: local a, file b']);
    expect(result).toEqual(expect.objectContaining({ columns: 1, tasks: 1 }));
  });

  it('keeps the local copy when timestamps are equal', () => {
    const local = [column('todo', [task('a', OLD, 'local')], OLD, 'Local')];
    const incoming = [column('todo', [task('a', OLD, 'file')], OLD, 'File')];
    expect(summary(merge(local, incoming).board)).toEqual(['Local: local']);
  });

  it('adds new columns after their predecessor in the file', () => {
    const local = [column('todo'), column('done')];
    const incoming = [column('todo'), column('review'), column('done'), column('archive')];
    const result = merge(local, incoming);
    expect(result.board.map((c) => c.id)).toEqual(['todo', 'review', 'done', 'archive']);
    expect(result.columns).toBe(2);
  });

  it('puts a new item first when nothing before it in the file is on the board', () => {
    const local = [column('todo', [task('a')])];
    const incoming = [column('todo', [task('new')])];
    expect(summary(merge(local, incoming).board)).toEqual(['todo: new, a']);
  });

  it('moves a task to the column it is in on the newer side', () => {
    const local = [column('todo', [task('a'), task('b')]), column('done', [task('c')])];
    const incoming = [column('todo', [task('b')]), column('done', [task('c'), task('a', NEW)])];
    expect(summary(merge(local, incoming).board)).toEqual(['todo: b', 'done: c, a']);
  });

  it('keeps a local move that is newer than the file', () => {
    const local = [column('todo', [task('b')]), column('done', [task('a', NEW)])];
    const incoming = [column('todo', [task('a'), task('b')]), column('done')];
    expect(summary(merge(local, incoming).board)).toEqual(['todo: b', 'done: a']);
  });

  it('takes the position of a column moved more recently in the file', () => {
    const local = [column('todo'), column('doing'), column('done')];
    const incoming = [column('done', [], NEW), column('todo'), column('doing')];
    expect(merge(local, incoming).board.map((c) => c.id)).toEqual(['done', 'todo', 'doing']);
  });

  it('keeps items that only one side has, so deletes are not merged', () => {
    const local = [column('todo', [task('a')]), column('local-only')];
    const incoming = [column('todo', [task('b')]), column('file-only')];
    expect(merge(local, incoming).board.map((c) => c.id)).toEqual([
      'todo',
      'file-only',
      'local-only',
    ]);
    expect(summary(merge(local, incoming).board)[0]).toBe('todo: b, a');
  });

  it('keeps the tasks of a column whose local copy wins', () => {
    const local = [column('todo', [task('a')], NEW, 'Local')];
    const incoming = [column('todo', [task('a'), task('b')], OLD, 'File')];
    expect(summary(merge(local, incoming).board)).toEqual(['Local: a, b']);
  });

  describe('deletions', () => {
    it('removes items the other side deleted after their last update', () => {
      const local = [column('todo', [task('a'), task('b')]), column('done')];
      const { board, result } = merge(local, [], { incoming: { a: NEW, done: NEW } });
      expect(summary(board)).toEqual(['todo: b']);
      expect(result.removed).toBe(2);
      expect(result.state.deleted).toEqual({ a: NEW, done: NEW });
    });

    it('keeps an item updated after it was deleted', () => {
      const local = [column('todo', [task('a', NEWER)])];
      const { board, result } = merge(local, [], { incoming: { a: NEW } });
      expect(summary(board)).toEqual(['todo: a']);
      expect(result.removed).toBe(0);
    });

    it('does not bring back an item the local side deleted', () => {
      const { board, result } = merge([column('todo')], [column('todo', [task('a')])], {
        local: { a: NEW },
      });
      expect(summary(board)).toEqual(['todo: ']);
      expect(result.changed).toBe(false);
    });

    it('keeps a deleted column that holds a task updated after the deletion', () => {
      const incoming = [column('todo', [task('a', NEWER)])];
      const { board } = merge([], incoming, { local: { todo: NEW } });
      expect(summary(board)).toEqual(['todo: a']);
    });

    it('keeps the later time for an item deleted on both sides', () => {
      const { result } = merge([], [], { local: { a: NEW }, incoming: { a: OLD } });
      expect(result.state.deleted).toEqual({ a: NEW });
      expect(result.changed).toBe(false);
    });

    it('counts a new deletion of an item that is not on the board as a change', () => {
      const { result } = merge([], [], { incoming: { gone: NEW } });
      expect(result.changed).toBe(true);
      expect(result.removed).toBe(0);
    });
  });
});

describe('old deletions', () => {
  it('drops deletions older than the retention period and keeps the rest', () => {
    const deleted = { old: EXPIRED, recent: NEW };
    expect(pruneTombstones(deleted, NOW)).toEqual({ recent: NEW });
  });

  it('keeps the same object when nothing is old enough to drop', () => {
    const deleted = { recent: NEW };
    expect(pruneTombstones(deleted, NOW)).toBe(deleted);
  });

  it('forgets old deletions on both sides when merging, without counting it as a change', () => {
    const { result } = merge([], [], { local: { a: EXPIRED, b: NEW }, incoming: { c: EXPIRED } });
    expect(result.state.deleted).toEqual({ b: NEW });
    expect(result.changed).toBe(false);
  });

  it('no longer removes an item whose deletion has been forgotten', () => {
    const local = [column('todo', [task('a', '1970-01-01T00:00:00.000Z')])];
    const { board, result } = merge(local, [], { incoming: { a: EXPIRED } });
    expect(summary(board)).toEqual(['todo: a']);
    expect(result.removed).toBe(0);
  });
});

describe('board files with deletions', () => {
  it('round-trips the deletions', () => {
    const state = { columns: [column('todo')], deleted: { a: NEW } };
    expect(parseBoardFile(serializeBoard(state))).toEqual(state);
  });

  it('ignores malformed deletions', () => {
    const file = JSON.stringify({
      format: 'angular-sandbox.kanban',
      version: 1,
      columns: [],
      deleted: { a: NEW, b: 'yesterday', c: 3 },
    });
    expect(parseBoardFile(file)?.deleted).toEqual({ a: NEW });
  });
});

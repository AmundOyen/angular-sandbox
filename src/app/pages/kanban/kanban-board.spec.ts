import { KanbanBoard, KanbanColumn, KanbanTask, mergeBoards } from './kanban-board';

const OLD = '2026-12-01T10:00:00.000Z';
const NEW = '2026-12-01T11:00:00.000Z';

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
    const result = mergeBoards(board, board);
    expect(result).toEqual({ board, columns: 0, tasks: 0 });
  });

  it('keeps the newer copy of a column and a task', () => {
    const local = [column('todo', [task('a', NEW, 'local a'), task('b', OLD, 'local b')])];
    const incoming = [
      column('todo', [task('a', OLD, 'file a'), task('b', NEW, 'file b')], NEW, 'To do'),
    ];
    const result = mergeBoards(local, incoming);
    expect(summary(result.board)).toEqual(['To do: local a, file b']);
    expect(result).toEqual(expect.objectContaining({ columns: 1, tasks: 1 }));
  });

  it('keeps the local copy when timestamps are equal', () => {
    const local = [column('todo', [task('a', OLD, 'local')], OLD, 'Local')];
    const incoming = [column('todo', [task('a', OLD, 'file')], OLD, 'File')];
    expect(summary(mergeBoards(local, incoming).board)).toEqual(['Local: local']);
  });

  it('adds new columns after their predecessor in the file', () => {
    const local = [column('todo'), column('done')];
    const incoming = [column('todo'), column('review'), column('done'), column('archive')];
    const result = mergeBoards(local, incoming);
    expect(result.board.map((c) => c.id)).toEqual(['todo', 'review', 'done', 'archive']);
    expect(result.columns).toBe(2);
  });

  it('puts a new item first when nothing before it in the file is on the board', () => {
    const local = [column('todo', [task('a')])];
    const incoming = [column('todo', [task('new')])];
    expect(summary(mergeBoards(local, incoming).board)).toEqual(['todo: new, a']);
  });

  it('moves a task to the column it is in on the newer side', () => {
    const local = [column('todo', [task('a'), task('b')]), column('done', [task('c')])];
    const incoming = [column('todo', [task('b')]), column('done', [task('c'), task('a', NEW)])];
    expect(summary(mergeBoards(local, incoming).board)).toEqual(['todo: b', 'done: c, a']);
  });

  it('keeps a local move that is newer than the file', () => {
    const local = [column('todo', [task('b')]), column('done', [task('a', NEW)])];
    const incoming = [column('todo', [task('a'), task('b')]), column('done')];
    expect(summary(mergeBoards(local, incoming).board)).toEqual(['todo: b', 'done: a']);
  });

  it('takes the position of a column moved more recently in the file', () => {
    const local = [column('todo'), column('doing'), column('done')];
    const incoming = [column('done', [], NEW), column('todo'), column('doing')];
    expect(mergeBoards(local, incoming).board.map((c) => c.id)).toEqual(['done', 'todo', 'doing']);
  });

  it('keeps items that only one side has, so deletes are not merged', () => {
    const local = [column('todo', [task('a')]), column('local-only')];
    const incoming = [column('todo', [task('b')]), column('file-only')];
    expect(mergeBoards(local, incoming).board.map((c) => c.id)).toEqual([
      'todo',
      'file-only',
      'local-only',
    ]);
    expect(summary(mergeBoards(local, incoming).board)[0]).toBe('todo: b, a');
  });

  it('keeps the tasks of a column whose local copy wins', () => {
    const local = [column('todo', [task('a')], NEW, 'Local')];
    const incoming = [column('todo', [task('a'), task('b')], OLD, 'File')];
    expect(summary(mergeBoards(local, incoming).board)).toEqual(['Local: a, b']);
  });
});

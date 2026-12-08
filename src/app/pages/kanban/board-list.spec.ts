import {
  BoardListState,
  DEFAULT_BOARD_ID,
  defaultBoardList,
  KanbanBoardInfo,
  mergeBoardLists,
  parseBoardListState,
} from './board-list';
import { NEVER_UPDATED, TOMBSTONE_RETENTION_MS } from './kanban-board';

const earlier = '2026-12-01T10:00:00.000Z';
const later = '2026-12-02T10:00:00.000Z';
const board = (id: string, name = id, updatedAt = earlier): KanbanBoardInfo => ({
  id,
  name,
  updatedAt,
});
const list = (boards: KanbanBoardInfo[], deleted = {}): BoardListState => ({ boards, deleted });
const names = (state: BoardListState) => state.boards.map((b) => b.name);
const now = Date.parse('2026-12-03T10:00:00.000Z');

describe('defaultBoardList', () => {
  it('has one board with a fixed id, so fresh lists merge into one board', () => {
    const fresh = defaultBoardList();
    expect(fresh.boards).toEqual([
      { id: DEFAULT_BOARD_ID, name: 'My board', updatedAt: NEVER_UPDATED },
    ]);
    expect(mergeBoardLists(fresh, defaultBoardList(), now).changed).toBe(false);
  });
});

describe('parseBoardListState', () => {
  it('reads a list and defaults missing timestamps to the oldest possible', () => {
    expect(
      parseBoardListState({ boards: [{ id: 'a', name: 'A' }], deleted: { b: earlier } }),
    ).toEqual(list([board('a', 'A', NEVER_UPDATED)], { b: earlier }));
  });

  it.each([
    ['null', null],
    ['no boards', { deleted: {} }],
    ['a board without a name', { boards: [{ id: 'a' }] }],
    ['an id that is not URL-safe', { boards: [{ id: 'a/b', name: 'A' }] }],
    ['repeated ids', { boards: [board('a'), board('a')] }],
  ])('rejects %s', (_, value) => {
    expect(parseBoardListState(value)).toBeNull();
  });
});

describe('mergeBoardLists', () => {
  it('adds boards from the other side after the board they follow', () => {
    const result = mergeBoardLists(
      list([board('a'), board('c')]),
      list([board('a'), board('b'), board('c')]),
      now,
    );
    expect(names(result.state)).toEqual(['a', 'b', 'c']);
    expect(result.changed).toBe(true);
  });

  it('keeps the newer name', () => {
    const local = list([board('a', 'Local', later)]);
    const incoming = list([board('a', 'Incoming', earlier)]);
    expect(mergeBoardLists(local, incoming, now)).toEqual({ state: local, changed: false });
    expect(names(mergeBoardLists(incoming, local, now).state)).toEqual(['Local']);
  });

  it('removes boards deleted on the other side, unless renamed after the deletion', () => {
    const local = list([board('a', 'a', earlier), board('b', 'b', later)]);
    const incoming = list([], { a: later, b: earlier });
    const result = mergeBoardLists(local, incoming, now);
    expect(names(result.state)).toEqual(['b']);
    expect(result.state.deleted).toEqual({ a: later, b: earlier });
    expect(result.changed).toBe(true);
  });

  it('forgets old deletions on both sides', () => {
    const old = new Date(now - TOMBSTONE_RETENTION_MS - 60_000).toISOString();
    const result = mergeBoardLists(list([], { x: old }), list([], { y: old }), now);
    expect(result.state.deleted).toEqual({});
  });
});

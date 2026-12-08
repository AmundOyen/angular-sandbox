import {
  isNewer,
  mergeOrder,
  mergeTombstones,
  NEVER_UPDATED,
  parseTombstones,
  pruneTombstones,
  Tombstones,
} from './kanban-board';

/** A board as listed on the boards page. Its columns and tasks are stored separately. */
export interface KanbanBoardInfo {
  readonly id: string;
  readonly name: string;
  /** ISO timestamp of the last rename. Decides which copy wins when lists are merged. */
  readonly updatedAt: string;
}

/** The user's boards, in the order they were created, together with the deleted boards. */
export interface BoardListState {
  readonly boards: readonly KanbanBoardInfo[];
  readonly deleted: Tombstones;
}

/**
 * The id of the board every user starts with. It is the board that existed before there could be
 * more than one, so that board shows up as the first board in the list.
 */
export const DEFAULT_BOARD_ID = 'kanban';

/** Board ids are used in URLs and as Firestore document ids. */
export const BOARD_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

/**
 * The list every user starts with: one board, with a fixed id that counts as never updated, so
 * fresh lists in different browsers merge into one board, and any rename wins.
 */
export function defaultBoardList(): BoardListState {
  return {
    boards: [{ id: DEFAULT_BOARD_ID, name: 'My board', updatedAt: NEVER_UPDATED }],
    deleted: {},
  };
}

/** Returns the list if `value` is a well-formed board list, otherwise `null`. */
export function parseBoardListState(value: unknown): BoardListState | null {
  const state = value as Partial<BoardListState> | null;
  if (!Array.isArray(state?.boards) || !state.boards.every(isBoardInfo)) {
    return null;
  }
  const ids = state.boards.map((board) => board.id);
  if (new Set(ids).size !== ids.length) {
    return null;
  }
  return {
    boards: state.boards.map(({ id, name, updatedAt }) => ({
      id,
      name,
      updatedAt:
        typeof updatedAt === 'string' && !Number.isNaN(Date.parse(updatedAt))
          ? new Date(updatedAt).toISOString()
          : NEVER_UPDATED,
    })),
    deleted: parseTombstones(state.deleted),
  };
}

function isBoardInfo(value: unknown): value is KanbanBoardInfo {
  const board = value as Partial<KanbanBoardInfo> | null;
  return (
    typeof board?.id === 'string' &&
    BOARD_ID_PATTERN.test(board.id) &&
    typeof board.name === 'string'
  );
}

/**
 * Merges `incoming` into `local` the way boards are merged (see `mergeBoards`): boards are matched
 * by id, the copy with the newer `updatedAt` wins, and a board is removed if either side deleted
 * it at or after its last rename. Old deletions are forgotten on both sides.
 */
export function mergeBoardLists(
  local: BoardListState,
  incoming: BoardListState,
  now = Date.now(),
): { state: BoardListState; changed: boolean } {
  const localDeleted = pruneTombstones(local.deleted, now);
  const deleted = mergeTombstones(localDeleted, pruneTombstones(incoming.deleted, now));
  const alive = (board: KanbanBoardInfo) =>
    !(board.id in deleted) || Date.parse(board.updatedAt) > Date.parse(deleted[board.id]);

  const localById = new Map(local.boards.map((board) => [board.id, board]));
  const wins = new Set(
    incoming.boards.filter((board) => isNewer(board, localById.get(board.id))).map((b) => b.id),
  );
  const boards = mergeOrder(local.boards, incoming.boards, wins).filter(alive);

  const after = new Set(boards.map((board) => board.id));
  const changed =
    boards.some((board) => wins.has(board.id)) ||
    local.boards.some((board) => !after.has(board.id)) ||
    Object.keys(deleted).some((id) => deleted[id] !== localDeleted[id]);
  return { state: { boards, deleted }, changed };
}

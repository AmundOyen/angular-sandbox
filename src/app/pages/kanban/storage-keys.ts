import { DEFAULT_BOARD_ID } from './board-list';

/** Where the board was kept before sign-in existed. Moved to the first user who opens the board. */
export const LEGACY_KANBAN_STORAGE_KEY = 'angular-sandbox.kanban.board';

/**
 * Each user's boards are cached in `localStorage` under their own keys. The first board keeps the
 * key it had when there was only one board.
 */
export function kanbanStorageKey(uid: string, boardId = DEFAULT_BOARD_ID): string {
  const key = `${LEGACY_KANBAN_STORAGE_KEY}.${uid}`;
  return boardId === DEFAULT_BOARD_ID ? key : `${key}.${boardId}`;
}

/** Each user's list of boards is cached in `localStorage` under their own key. */
export function boardListStorageKey(uid: string): string {
  return `angular-sandbox.kanban.boards.${uid}`;
}

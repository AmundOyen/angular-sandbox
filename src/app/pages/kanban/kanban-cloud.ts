import { InjectionToken } from '@angular/core';

import { BoardListState } from './board-list';
import { BoardState } from './kanban-board';

/** A document in the cloud that the app keeps in sync with a copy in the browser. */
export interface CloudDocument<T> {
  /**
   * Calls `onRemote` with the stored document now and whenever another tab or device changes it,
   * or with `null` if nothing is stored yet. The app's own saves are not echoed back.
   */
  watch(onRemote: (state: T | null) => void, onError: (error: unknown) => void): () => void;
  /** Stores the document. Resolves once the server has it. */
  save(state: T): Promise<void>;
}

/** A user's boards in the cloud. Implemented with Firestore. */
export interface KanbanCloud {
  /** The list of the user's boards, with their names. */
  boardList(): CloudDocument<BoardListState>;
  /** The columns and tasks of one board. */
  board(boardId: string): CloudDocument<BoardState>;
  /** Deletes the columns and tasks of a board. */
  deleteBoard(boardId: string): Promise<void>;
}

/** Connects to a user's boards in the cloud. The default loads Firestore in its own chunk. */
export const KANBAN_CLOUD = new InjectionToken<(uid: string) => Promise<KanbanCloud>>(
  'KANBAN_CLOUD',
  {
    providedIn: 'root',
    factory: () => (uid) =>
      import('./firestore-kanban-cloud').then((m) => m.createFirestoreKanbanCloud(uid)),
  },
);

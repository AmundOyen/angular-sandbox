import { InjectionToken } from '@angular/core';

import { BoardState } from './kanban-board';

/** A user's board in the cloud. Implemented with Firestore. */
export interface KanbanCloud {
  /**
   * Calls `onRemote` with the stored board now and whenever another tab or device changes it,
   * or with `null` if the user has no board stored yet. The app's own saves are not echoed back.
   */
  watch(
    onRemote: (state: BoardState | null) => void,
    onError: (error: unknown) => void,
  ): () => void;
  /** Stores the board. Resolves once the server has it. */
  save(state: BoardState): Promise<void>;
}

/** Connects to a user's board in the cloud. The default loads Firestore in its own chunk. */
export const KANBAN_CLOUD = new InjectionToken<(uid: string) => Promise<KanbanCloud>>(
  'KANBAN_CLOUD',
  {
    providedIn: 'root',
    factory: () => (uid) =>
      import('./firestore-kanban-cloud').then((m) => m.createFirestoreKanbanCloud(uid)),
  },
);

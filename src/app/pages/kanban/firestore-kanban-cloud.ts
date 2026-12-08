import {
  deleteDoc,
  doc,
  DocumentReference,
  getFirestore,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';

import { firebaseApp } from '../../firebase/firebase-app';
import { BoardListState, parseBoardListState } from './board-list';
import { BoardState, parseBoardState } from './kanban-board';
import { CloudDocument, KanbanCloud } from './kanban-cloud';

/**
 * Each board is one document, `users/{uid}/boards/{boardId}`, and the list of boards is
 * `users/{uid}/boardLists/kanban`. Only the user can read and write them (see firestore.rules).
 */
export function createFirestoreKanbanCloud(uid: string): KanbanCloud {
  const firestore = getFirestore(firebaseApp());
  const boardRef = (boardId: string) => doc(firestore, 'users', uid, 'boards', boardId);
  return {
    boardList: () =>
      cloudDocument(
        doc(firestore, 'users', uid, 'boardLists', 'kanban'),
        parseBoardListState,
        (state: BoardListState) => ({ boards: state.boards, deleted: state.deleted }),
      ),
    board: (boardId) =>
      cloudDocument(boardRef(boardId), parseBoardState, (state: BoardState) => ({
        columns: state.columns,
        deleted: state.deleted,
      })),
    deleteBoard: (boardId) => deleteDoc(boardRef(boardId)),
  };
}

function cloudDocument<T>(
  ref: DocumentReference,
  parse: (data: unknown) => T | null,
  fields: (state: T) => Record<string, unknown>,
): CloudDocument<T> {
  return {
    watch: (onRemote, onError) =>
      onSnapshot(
        ref,
        (snapshot) => {
          // Our own writes show up first as pending; the app already has them.
          if (snapshot.metadata.hasPendingWrites) {
            return;
          }
          if (!snapshot.exists()) {
            onRemote(null);
            return;
          }
          const state = parse(snapshot.data());
          if (state) {
            onRemote(state);
          } else {
            // Never overwrite a document we can't read; it may be from a newer version of the app.
            onError(new Error(`The document ${ref.path} is not in a format this app can read.`));
          }
        },
        onError,
      ),
    save: (state) => setDoc(ref, { ...fields(state), savedAt: serverTimestamp() }),
  };
}

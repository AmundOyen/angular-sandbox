import { doc, getFirestore, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';

import { firebaseApp } from '../../firebase/firebase-app';
import { BoardState, parseBoardState } from './kanban-board';
import { KanbanCloud } from './kanban-cloud';

/** Each user's board is one document, readable and writable only by them (see firestore.rules). */
export function createFirestoreKanbanCloud(uid: string): KanbanCloud {
  const ref = doc(getFirestore(firebaseApp()), 'users', uid, 'boards', 'kanban');
  return {
    watch: (onRemote, onError) =>
      onSnapshot(
        ref,
        (snapshot) => {
          // Our own writes show up first as pending; the board already has them.
          if (snapshot.metadata.hasPendingWrites) {
            return;
          }
          if (!snapshot.exists()) {
            onRemote(null);
            return;
          }
          const state = parseBoardState(snapshot.data());
          if (state) {
            onRemote(state);
          } else {
            // Never overwrite a document we can't read; it may be from a newer version of the app.
            onError(
              new Error('The board stored in the cloud is not in a format this app can read.'),
            );
          }
        },
        onError,
      ),
    save: (state: BoardState) =>
      setDoc(ref, { columns: state.columns, deleted: state.deleted, savedAt: serverTimestamp() }),
  };
}

import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import {
  sanitizeSavedJobForStorage,
  type NormalizedJob,
  type StoredSavedJob,
} from './jobTypes';

function getTimestampMillis(value: unknown): number {
  if (!value || typeof value !== 'object') return 0;
  if ('toMillis' in value && typeof (value as { toMillis: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if ('seconds' in value && typeof (value as { seconds: unknown }).seconds === 'number') {
    return (value as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function subscribeToSavedJobs(
  uid: string,
  onData: (jobs: StoredSavedJob[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/savedJobs`;
  // Mandatory where('uid', '==', uid) satisfies hardened allow list rule
  const q = query(collection(db, 'users', uid, 'savedJobs'), where('uid', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((snap) => ({
          id: snap.id,
          ...(snap.data() as Omit<StoredSavedJob, 'id'>),
        }))
        .sort((a, b) => getTimestampMillis(b.savedAt) - getTimestampMillis(a.savedAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveJobToFirestore(uid: string, job: NormalizedJob): Promise<string> {
  const sanitized = sanitizeSavedJobForStorage(uid, job);
  if (!sanitized.valid) {
    throw new Error(sanitized.error);
  }

  const path = `users/${uid}/savedJobs/${sanitized.docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'savedJobs', sanitized.docId), {
      ...sanitized.data,
      savedAt: serverTimestamp(),
    });
    return sanitized.docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeSavedJobFromFirestore(uid: string, jobId: string): Promise<void> {
  const path = `users/${uid}/savedJobs/${jobId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'savedJobs', jobId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

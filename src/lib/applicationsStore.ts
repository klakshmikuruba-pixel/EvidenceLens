import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import { getTimestampMs } from './phase6Engine';
import {
  ACTIVITY_CONSTRAINTS,
  APPLICATION_CONSTRAINTS,
  sanitizeApplicationInput,
  type ApplicationFormInput,
  type ApplicationStatus,
  type SanitizedApplicationData,
  type StoredActivityEvent,
  type StoredJobApplication,
} from './phase6Types';

function createValidDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.slice(0, 64);
}

export function subscribeToApplications(
  uid: string,
  onData: (applications: StoredJobApplication[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/applications`;
  // Mandatory where('uid', '==', uid) satisfies hardened allow list rule
  const q = query(collection(db, 'users', uid, 'applications'), where('uid', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((snap) => ({
          id: snap.id,
          ...(snap.data() as Omit<StoredJobApplication, 'id'>),
        }))
        .sort((a, b) => getTimestampMs(b.updatedAt) - getTimestampMs(a.updatedAt));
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

export function subscribeToActivityEvents(
  uid: string,
  onData: (events: StoredActivityEvent[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/activity`;
  const q = query(collection(db, 'users', uid, 'activity'), where('uid', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((snap) => ({
          id: snap.id,
          ...(snap.data() as Omit<StoredActivityEvent, 'id'>),
        }))
        .sort((a, b) => getTimestampMs(b.timestamp) - getTimestampMs(a.timestamp));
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

export async function recordActivityEvent(params: {
  uid: string;
  action: string;
  relatedEntity: string;
  enabled?: boolean;
}): Promise<void> {
  if (params.enabled === false) return;
  const action = params.action.trim().slice(0, ACTIVITY_CONSTRAINTS.ACTION_MAX);
  if (!action) return;
  const relatedEntity = params.relatedEntity.trim().slice(0, ACTIVITY_CONSTRAINTS.RELATED_ENTITY_MAX);
  const eventId = createValidDocId('act');
  const path = `users/${params.uid}/activity/${eventId}`;

  try {
    await setDoc(doc(db, 'users', params.uid, 'activity', eventId), {
      uid: params.uid,
      action,
      relatedEntity,
      timestamp: serverTimestamp(),
    });
  } catch (error) {
    // Activity logging is best-effort and should not block primary user writes,
    // but still routes through handleFirestoreError if callers choose to catch.
    try {
      handleFirestoreError(error, OperationType.CREATE, path);
    } catch {
      // Non-blocking audit write
    }
  }
}

export async function getApplicationById(
  uid: string,
  applicationId: string
): Promise<StoredJobApplication | null> {
  if (!APPLICATION_CONSTRAINTS.ID_PATTERN.test(applicationId)) {
    return null;
  }
  const path = `users/${uid}/applications/${applicationId}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'applications', applicationId));
    if (!snap.exists()) return null;
    return {
      id: snap.id,
      ...(snap.data() as Omit<StoredJobApplication, 'id'>),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createApplicationRecord(params: {
  uid: string;
  input: SanitizedApplicationData | ApplicationFormInput;
  recordActivity?: boolean;
}): Promise<string> {
  const validation = sanitizeApplicationInput(params.input);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const applicationId = createValidDocId('app');
  const path = `users/${params.uid}/applications/${applicationId}`;

  try {
    await setDoc(doc(db, 'users', params.uid, 'applications', applicationId), {
      uid: params.uid,
      ...validation.data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await recordActivityEvent({
      uid: params.uid,
      action: 'Recorded job application',
      relatedEntity: `${validation.data.role} at ${validation.data.company}`,
      enabled: params.recordActivity,
    });

    return applicationId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateApplicationRecord(params: {
  uid: string;
  applicationId: string;
  input: SanitizedApplicationData | ApplicationFormInput;
  recordActivity?: boolean;
}): Promise<void> {
  if (!APPLICATION_CONSTRAINTS.ID_PATTERN.test(params.applicationId)) {
    throw new Error('Invalid application ID.');
  }

  const validation = sanitizeApplicationInput(params.input);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const path = `users/${params.uid}/applications/${params.applicationId}`;
  const { externalJobId: _immutableJobId, ...editableFields } = validation.data;
  void _immutableJobId;

  try {
    await updateDoc(doc(db, 'users', params.uid, 'applications', params.applicationId), {
      ...editableFields,
      updatedAt: serverTimestamp(),
    });

    await recordActivityEvent({
      uid: params.uid,
      action: 'Updated job application',
      relatedEntity: `${validation.data.role} at ${validation.data.company} (${validation.data.status})`,
      enabled: params.recordActivity,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateApplicationStatusOnly(params: {
  uid: string;
  applicationId: string;
  status: ApplicationStatus;
  summaryLabel?: string;
  recordActivity?: boolean;
}): Promise<void> {
  if (!APPLICATION_CONSTRAINTS.ID_PATTERN.test(params.applicationId)) {
    throw new Error('Invalid application ID.');
  }
  const path = `users/${params.uid}/applications/${params.applicationId}`;
  try {
    await updateDoc(doc(db, 'users', params.uid, 'applications', params.applicationId), {
      status: params.status,
      updatedAt: serverTimestamp(),
    });

    if (params.summaryLabel) {
      await recordActivityEvent({
        uid: params.uid,
        action: `Changed application status to ${params.status}`,
        relatedEntity: params.summaryLabel,
        enabled: params.recordActivity,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteApplicationRecord(params: {
  uid: string;
  applicationId: string;
  summaryLabel?: string;
  recordActivity?: boolean;
}): Promise<void> {
  if (!APPLICATION_CONSTRAINTS.ID_PATTERN.test(params.applicationId)) {
    throw new Error('Invalid application ID.');
  }
  const path = `users/${params.uid}/applications/${params.applicationId}`;
  try {
    await deleteDoc(doc(db, 'users', params.uid, 'applications', params.applicationId));
    if (params.summaryLabel) {
      await recordActivityEvent({
        uid: params.uid,
        action: 'Deleted job application',
        relatedEntity: params.summaryLabel,
        enabled: params.recordActivity,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import {
  sanitizeEvidenceDraft,
  sanitizeResumePayloadForStorage,
  type EvidenceDraftInput,
  type ExtractedEvidenceCandidate,
  type ParsedResumePayload,
  type RetentionMode,
  type StoredEvidenceItem,
  type StoredResumeRecord,
} from './evidenceTypes';

function createValidDocId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${randomPart}`.slice(0, 64);
}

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

export function formatFirestoreTimestamp(value: unknown): string {
  const ms = getTimestampMillis(value);
  if (!ms) return 'Just now';
  return new Date(ms).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function subscribeToUserResumes(
  uid: string,
  onData: (resumes: StoredResumeRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/resumes`;
  const q = query(collection(db, 'users', uid, 'resumes'), where('uid', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((snap) => ({
          id: snap.id,
          ...(snap.data() as Omit<StoredResumeRecord, 'id'>),
        }))
        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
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

export function subscribeToUserEvidence(
  uid: string,
  onData: (items: StoredEvidenceItem[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/evidence`;
  const q = query(collection(db, 'users', uid, 'evidence'), where('uid', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((snap) => ({
          id: snap.id,
          ...(snap.data() as Omit<StoredEvidenceItem, 'id'>),
        }))
        .sort((a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt));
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

export async function saveParsedResumeAndEvidence(params: {
  uid: string;
  parsed: ParsedResumePayload;
  selectedCandidates: ExtractedEvidenceCandidate[];
  retentionMode: RetentionMode;
  replaceExistingResumes: boolean;
  replaceResumeLinkedEvidence: boolean;
}): Promise<{ resumeId: string; importedCount: number }> {
  const {
    uid,
    parsed,
    selectedCandidates,
    retentionMode,
    replaceExistingResumes,
    replaceResumeLinkedEvidence,
  } = params;

  const resumeId = createValidDocId('res');
  const resumePath = `users/${uid}/resumes/${resumeId}`;

  try {
    const batch = writeBatch(db);

    if (replaceExistingResumes) {
      const existingResumesSnap = await getDocs(
        query(collection(db, 'users', uid, 'resumes'), where('uid', '==', uid))
      );
      for (const docSnap of existingResumesSnap.docs) {
        batch.delete(docSnap.ref);
      }
    }

    if (replaceResumeLinkedEvidence) {
      const existingEvidenceSnap = await getDocs(
        query(collection(db, 'users', uid, 'evidence'), where('uid', '==', uid))
      );
      for (const docSnap of existingEvidenceSnap.docs) {
        const data = docSnap.data() as { resumeId?: string };
        if (data.resumeId && data.resumeId.trim() !== '') {
          batch.delete(docSnap.ref);
        }
      }
    }

    const sanitizedResume = sanitizeResumePayloadForStorage(uid, parsed, retentionMode);
    const resumeRef = doc(db, 'users', uid, 'resumes', resumeId);
    batch.set(resumeRef, {
      ...sanitizedResume,
      createdAt: serverTimestamp(),
    });

    let importedCount = 0;
    for (const candidate of selectedCandidates) {
      const validation = sanitizeEvidenceDraft({
        skill: candidate.skill,
        sourceSection: candidate.sourceSection,
        evidenceType: candidate.evidenceType,
        projectName: candidate.projectName,
        description: candidate.description,
        evidenceUrl: candidate.evidenceUrl,
        evidenceText: candidate.evidenceText,
        assessmentState: candidate.assessmentState,
        assessmentExplanation: candidate.assessmentExplanation,
        confirmationStatus: 'unreviewed',
        resumeId,
      });
      if (!validation.valid) continue;

      const evId = createValidDocId('ev');
      const evRef = doc(db, 'users', uid, 'evidence', evId);
      batch.set(evRef, {
        uid,
        ...validation.data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      importedCount += 1;
    }

    await batch.commit();
    return { resumeId, importedCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, resumePath);
  }
}

export async function deleteStoredResume(params: {
  uid: string;
  resumeId: string;
  alsoDeleteLinkedEvidence: boolean;
}): Promise<{ deletedEvidenceCount: number }> {
  const { uid, resumeId, alsoDeleteLinkedEvidence } = params;
  const resumePath = `users/${uid}/resumes/${resumeId}`;

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'resumes', resumeId));

    let deletedEvidenceCount = 0;
    if (alsoDeleteLinkedEvidence) {
      const evSnap = await getDocs(
        query(collection(db, 'users', uid, 'evidence'), where('uid', '==', uid))
      );
      for (const snap of evSnap.docs) {
        const data = snap.data() as { resumeId?: string };
        if (data.resumeId === resumeId) {
          batch.delete(snap.ref);
          deletedEvidenceCount += 1;
        }
      }
    }

    await batch.commit();
    return { deletedEvidenceCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, resumePath);
  }
}

export async function createManualEvidenceItem(
  uid: string,
  input: EvidenceDraftInput
): Promise<string> {
  const validation = sanitizeEvidenceDraft({
    ...input,
    confirmationStatus: 'confirmed',
    resumeId: '',
  });
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const evidenceId = createValidDocId('ev');
  const path = `users/${uid}/evidence/${evidenceId}`;

  try {
    await setDoc(doc(db, 'users', uid, 'evidence', evidenceId), {
      uid,
      ...validation.data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return evidenceId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEvidenceItem(
  uid: string,
  evidenceId: string,
  input: Omit<EvidenceDraftInput, 'resumeId'>
): Promise<void> {
  const validation = sanitizeEvidenceDraft({
    ...input,
    confirmationStatus: 'edited',
    resumeId: '',
  });
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const path = `users/${uid}/evidence/${evidenceId}`;
  const { resumeId: _ignoredResumeId, ...editableFields } = validation.data;
  void _ignoredResumeId;

  try {
    await updateDoc(doc(db, 'users', uid, 'evidence', evidenceId), {
      ...editableFields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function confirmEvidenceItem(uid: string, evidenceId: string): Promise<void> {
  const path = `users/${uid}/evidence/${evidenceId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'evidence', evidenceId), {
      confirmationStatus: 'confirmed',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEvidenceItem(uid: string, evidenceId: string): Promise<void> {
  const path = `users/${uid}/evidence/${evidenceId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'evidence', evidenceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

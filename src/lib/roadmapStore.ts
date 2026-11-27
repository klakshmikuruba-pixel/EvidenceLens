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
import { isSafeHttpUrl } from './evidenceTypes';
import type { StoredSavedJob } from './jobTypes';
import {
  ROADMAP_CONSTRAINTS,
  recomputeRoadmapCounts,
  sanitizeRoadmapForStorage,
  type RoadmapTask,
  type RoadmapTaskStatus,
  type StoredCareerRoadmap,
} from './phase5Types';

function createRoadmapDocId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `rm_${rand}`.slice(0, 64);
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

export function subscribeToCareerRoadmaps(
  uid: string,
  onData: (roadmaps: StoredCareerRoadmap[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/roadmaps`;
  const q = query(collection(db, 'users', uid, 'roadmaps'), where('uid', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((snap) => ({
          id: snap.id,
          ...(snap.data() as Omit<StoredCareerRoadmap, 'id'>),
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

export async function createCareerRoadmap(params: {
  uid: string;
  targetRole: string;
  targetJobIds: string[];
  tasks: Partial<RoadmapTask>[];
}): Promise<string> {
  const sanitized = sanitizeRoadmapForStorage(params);
  if (!sanitized.valid) {
    throw new Error(sanitized.error);
  }

  const roadmapId = createRoadmapDocId();
  const path = `users/${params.uid}/roadmaps/${roadmapId}`;

  try {
    await setDoc(doc(db, 'users', params.uid, 'roadmaps', roadmapId), {
      ...sanitized.data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return roadmapId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRoadmapTaskInFirestore(params: {
  uid: string;
  roadmap: StoredCareerRoadmap;
  taskId: string;
  updates: {
    status?: RoadmapTaskStatus;
    linkedEvidenceId?: string;
    evidenceUrl?: string;
  };
}): Promise<void> {
  const { uid, roadmap, taskId, updates } = params;
  const path = `users/${uid}/roadmaps/${roadmap.id}`;

  const nextTasks: RoadmapTask[] = roadmap.tasks.map((task) => {
    if (task.id !== taskId) return task;
    const nextStatus: RoadmapTaskStatus = updates.status ?? task.status;
    const rawUrl =
      updates.evidenceUrl !== undefined ? updates.evidenceUrl.trim() : task.evidenceUrl;
    const safeUrl =
      rawUrl && isSafeHttpUrl(rawUrl) ? rawUrl.slice(0, ROADMAP_CONSTRAINTS.URL_MAX) : '';
    const nextLinkedId =
      updates.linkedEvidenceId !== undefined
        ? ROADMAP_CONSTRAINTS.ID_PATTERN.test(updates.linkedEvidenceId)
          ? updates.linkedEvidenceId
          : ''
        : task.linkedEvidenceId;

    return {
      ...task,
      status: nextStatus,
      completedAt:
        nextStatus === 'completed'
          ? task.completedAt || new Date().toISOString()
          : '',
      linkedEvidenceId: nextLinkedId,
      evidenceUrl: safeUrl,
    };
  });

  const { completedTaskCount, totalTaskCount } = recomputeRoadmapCounts(nextTasks);

  try {
    await updateDoc(doc(db, 'users', uid, 'roadmaps', roadmap.id), {
      tasks: nextTasks,
      completedTaskCount,
      totalTaskCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCareerRoadmap(uid: string, roadmapId: string): Promise<void> {
  const path = `users/${uid}/roadmaps/${roadmapId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'roadmaps', roadmapId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function getSavedJobById(uid: string, jobId: string): Promise<StoredSavedJob | null> {
  if (!ROADMAP_CONSTRAINTS.ID_PATTERN.test(jobId)) return null;
  const path = `users/${uid}/savedJobs/${jobId}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'savedJobs', jobId));
    if (!snap.exists()) return null;
    return {
      id: snap.id,
      ...(snap.data() as Omit<StoredSavedJob, 'id'>),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

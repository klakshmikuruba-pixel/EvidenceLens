import {
  EmailAuthProvider,
  deleteUser,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, googleProvider } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import {
  DEFAULT_PRIVACY_PREFERENCES,
  sanitizePrivacyPreferencesInput,
  type PrivacyPreferencesInput,
  type PrivacyPreferencesRecord,
} from './phase6Types';

export const USER_SUBCOLLECTIONS = [
  'resumes',
  'evidence',
  'savedJobs',
  'applications',
  'roadmaps',
  'activity',
  'privacyPreferences',
] as const;

export type UserSubcollectionName = (typeof USER_SUBCOLLECTIONS)[number];

export function subscribeToPrivacyPreferences(
  uid: string,
  onData: (prefs: PrivacyPreferencesInput, persisted: boolean, updatedAt?: unknown) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/privacyPreferences/settings`;
  const ref = doc(db, 'users', uid, 'privacyPreferences', 'settings');

  return onSnapshot(
    ref,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as Partial<PrivacyPreferencesRecord>;
        onData(
          {
            defaultResumeRetention:
              data.defaultResumeRetention === 'include_redacted_text'
                ? 'include_redacted_text'
                : 'structured_only',
            allowAiProcessingByDefault: Boolean(data.allowAiProcessingByDefault),
            recordActivityHistory:
              data.recordActivityHistory === undefined ? true : Boolean(data.recordActivityHistory),
          },
          true,
          data.updatedAt
        );
      } else {
        onData({ ...DEFAULT_PRIVACY_PREFERENCES }, false, undefined);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function savePrivacyPreferences(
  uid: string,
  input: PrivacyPreferencesInput
): Promise<void> {
  const validation = sanitizePrivacyPreferencesInput(input);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const path = `users/${uid}/privacyPreferences/settings`;
  try {
    await setDoc(doc(db, 'users', uid, 'privacyPreferences', 'settings'), {
      uid,
      ...validation.data,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Deletes every document in a single user-owned subcollection in chunked Firestore batches
 * (strictly scoped via users/{uid}/{subcollection} + where('uid', '==', uid)).
 */
export async function deleteUserSubcollection(
  uid: string,
  subcollection: UserSubcollectionName
): Promise<number> {
  const path = `users/${uid}/${subcollection}`;
  try {
    const q = query(collection(db, 'users', uid, subcollection), where('uid', '==', uid));
    const snapshot = await getDocs(q);
    if (snapshot.empty) return 0;

    const docs = snapshot.docs;
    const CHUNK_SIZE = 400;
    for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const snap of docs.slice(i, i + CHUNK_SIZE)) {
        batch.delete(snap.ref);
      }
      await batch.commit();
    }

    return docs.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface WorkspaceClearSummary {
  deletedCounts: Record<Exclude<UserSubcollectionName, 'privacyPreferences'>, number>;
  totalDeleted: number;
}

/**
 * Clears all workspace records (resumes, evidence, saved jobs, applications, roadmaps, activity)
 * while preserving the user's verified account, profile, and privacy preferences.
 */
export async function clearAllUserWorkspaceData(uid: string): Promise<WorkspaceClearSummary> {
  const targets: Array<Exclude<UserSubcollectionName, 'privacyPreferences'>> = [
    'resumes',
    'evidence',
    'savedJobs',
    'applications',
    'roadmaps',
    'activity',
  ];

  const deletedCounts = {
    resumes: 0,
    evidence: 0,
    savedJobs: 0,
    applications: 0,
    roadmaps: 0,
    activity: 0,
  };

  let totalDeleted = 0;
  for (const name of targets) {
    const count = await deleteUserSubcollection(uid, name);
    deletedCounts[name] = count;
    totalDeleted += count;
  }

  return { deletedCounts, totalDeleted };
}

export async function reauthenticateUserForDeletion(
  user: User,
  password?: string
): Promise<void> {
  const providerIds = user.providerData.map((p) => p.providerId);
  if (password && user.email && providerIds.includes('password')) {
    const credential = EmailAuthProvider.credential(user.email, password);
    await reauthenticateWithCredential(user, credential);
    return;
  }
  if (providerIds.includes('google.com')) {
    await reauthenticateWithPopup(user, googleProvider);
    return;
  }
  throw new Error(
    'Enter your account password to confirm your identity before permanently deleting your account.'
  );
}

/**
 * Permanently deletes all user-owned Firestore subcollections, the parent users/{uid} document,
 * and the Firebase Authentication account. Does not touch any other user or shared data.
 * Re-authenticates first when password or Google provider is supplied so partial deletion does not occur
 * due to auth/requires-recent-login.
 */
export async function deleteUserAccountAndAllData(params: {
  user: User;
  password?: string;
  useGoogleReauth?: boolean;
}): Promise<{ deletedDocuments: number }> {
  const { user, password, useGoogleReauth } = params;
  const uid = user.uid;

  if (password && user.email) {
    await reauthenticateUserForDeletion(user, password);
  } else if (useGoogleReauth) {
    await reauthenticateUserForDeletion(user);
  }

  // Delete all subcollections first while parent users/{uid} still exists
  let deletedDocuments = 0;
  for (const sub of USER_SUBCOLLECTIONS) {
    deletedDocuments += await deleteUserSubcollection(uid, sub);
  }

  // Delete parent profile document
  const profilePath = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
    deletedDocuments += 1;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, profilePath);
  }

  // Finally delete the Firebase Authentication user account
  await deleteUser(user);

  return { deletedDocuments };
}

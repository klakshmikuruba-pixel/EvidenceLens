import type { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import {
  PROFILE_CONSTRAINTS,
  sanitizeProfileUpdate,
  type UserProfileRecord,
  type UserProfileUpdateInput,
} from './authPolicy';

export async function ensureVerifiedUserProfile(user: User): Promise<UserProfileRecord> {
  if (!user.emailVerified || !user.email) {
    throw new Error('Verified email is required before initializing a Firestore user profile.');
  }

  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  try {
    const snapshot = await getDoc(ref);
    if (snapshot.exists()) {
      return snapshot.data() as UserProfileRecord;
    }

    const fallbackName = (user.displayName || user.email.split('@')[0] || 'Student')
      .trim()
      .slice(0, PROFILE_CONSTRAINTS.DISPLAY_NAME_MAX);

    const newProfile: UserProfileRecord = {
      uid: user.uid,
      displayName: fallbackName || 'Student',
      email: user.email,
      emailVerified: true,
      targetRole: '',
      experienceLevel: '',
      preferredLocations: [],
      preferredJobTypes: [],
      remotePreference: '',
      onboardingCompleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newProfile);
    const createdSnap = await getDoc(ref);
    return (createdSnap.data() as UserProfileRecord) ?? newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeToUserProfile(
  uid: string,
  onData: (profile: UserProfileRecord | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  return onSnapshot(
    ref,
    (snapshot) => {
      if (snapshot.exists()) {
        onData(snapshot.data() as UserProfileRecord);
      } else {
        onData(null);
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

export async function updateVerifiedUserProfile(
  uid: string,
  input: UserProfileUpdateInput
): Promise<void> {
  const validation = sanitizeProfileUpdate(input);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    await updateDoc(ref, {
      ...validation.data,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

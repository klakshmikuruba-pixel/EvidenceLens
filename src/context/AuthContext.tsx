import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  applyActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  verifyPasswordResetCode,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  type UserProfileRecord,
  type UserProfileUpdateInput,
} from '../lib/authPolicy';
import {
  ensureVerifiedUserProfile,
  subscribeToUserProfile,
  updateVerifiedUserProfile,
} from '../lib/userProfile';

async function sendVerificationEmailSafely(targetUser: User): Promise<void> {
  // Use Firebase's default authorized authDomain handler on the first call so
  // non-allowlisted preview or localhost origins never fail with
  // auth/unauthorized-continue-uri and trigger auth/too-many-requests on retry.
  await sendEmailVerification(targetUser);
}

async function sendPasswordResetSafely(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email);
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  profile: UserProfileRecord | null;
  profileLoading: boolean;
  profileError: string | null;
  signUpWithEmail: (displayName: string, email: string, password: string) => Promise<User>;
  signInWithEmail: (email: string, password: string) => Promise<User>;
  signInWithGoogle: () => Promise<User>;
  logout: () => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshCurrentUser: () => Promise<boolean>;
  requestPasswordReset: (email: string) => Promise<void>;
  verifyResetCode: (oobCode: string) => Promise<string>;
  confirmNewPassword: (oobCode: string, newPassword: string) => Promise<void>;
  applyVerificationCode: (oobCode: string) => Promise<void>;
  updateProfileData: (input: UserProfileUpdateInput) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authVersion, setAuthVersion] = useState(0);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (!mounted) return;
      if (!firebaseUser) {
        setUser(null);
        setAuthReady(true);
        setProfile(null);
        setProfileLoading(false);
        setProfileError(null);
        return;
      }

      if (!firebaseUser.emailVerified) {
        // Refresh once on session restore so users who verified in another tab are recognized immediately.
        void (async () => {
          try {
            await reload(firebaseUser);
            if (auth.currentUser?.emailVerified) {
              await auth.currentUser.getIdToken(true);
            }
          } catch {
            // Keep existing Firebase user state if reload fails transiently.
          } finally {
            if (mounted) {
              setUser(auth.currentUser);
              setAuthReady(true);
              setAuthVersion((v) => v + 1);
            }
          }
        })();
        return;
      }

      setUser(firebaseUser);
      setAuthReady(true);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Load and subscribe to users/{uid} ONLY when authenticated AND emailVerified === true.
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setProfile(null);
      setProfileLoading(false);
      return;
    }

    let active = true;
    let unsubscribeSnapshot: (() => void) | null = null;
    setProfileLoading(true);
    setProfileError(null);

    void (async () => {
      try {
        const tokenResult = await user.getIdTokenResult();
        if (!tokenResult.claims.email_verified) {
          await user.getIdToken(true);
        }
        await ensureVerifiedUserProfile(user);
        if (!active) return;

        unsubscribeSnapshot = subscribeToUserProfile(
          user.uid,
          (docData) => {
            if (!active) return;
            setProfile(docData);
            setProfileLoading(false);
          },
          (err) => {
            if (!active) return;
            setProfileError(err.message);
            setProfileLoading(false);
          }
        );
      } catch (err) {
        if (!active) return;
        setProfileError(err instanceof Error ? err.message : 'Unable to load your profile.');
        setProfileLoading(false);
      }
    })();

    return () => {
      active = false;
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
      }
    };
  }, [authReady, user, authVersion]);

  const signUpWithEmail = useCallback(
    async (displayName: string, email: string, password: string): Promise<User> => {
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      const trimmedName = displayName.trim();
      if (trimmedName) {
        await updateProfile(credential.user, { displayName: trimmedName });
      }
      try {
        await sendVerificationEmailSafely(credential.user);
      } finally {
        setUser(auth.currentUser);
        setAuthVersion((v) => v + 1);
      }
      return credential.user;
    },
    []
  );

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<User> => {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    await reload(credential.user);
    if (credential.user.emailVerified) {
      await credential.user.getIdToken(true);
    }
    setUser(auth.currentUser);
    setAuthVersion((v) => v + 1);
    return credential.user;
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User> => {
    const credential = await signInWithPopup(auth, googleProvider);
    if (credential.user.emailVerified) {
      await credential.user.getIdToken(true);
    }
    setUser(auth.currentUser);
    setAuthVersion((v) => v + 1);
    return credential.user;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    await signOut(auth);
    setProfile(null);
    setProfileError(null);
  }, []);

  const resendVerificationEmail = useCallback(async (): Promise<void> => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error('Sign in first so we can send a fresh verification email to your account.');
    }
    await sendVerificationEmailSafely(current);
  }, []);

  const refreshCurrentUser = useCallback(async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) {
      return false;
    }
    await reload(current);
    const verified = Boolean(auth.currentUser?.emailVerified);
    if (verified && auth.currentUser) {
      await auth.currentUser.getIdToken(true);
    }
    setUser(auth.currentUser);
    setAuthVersion((v) => v + 1);
    return verified;
  }, []);

  const requestPasswordReset = useCallback(async (email: string): Promise<void> => {
    await sendPasswordResetSafely(email);
  }, []);

  const verifyResetCode = useCallback(async (oobCode: string): Promise<string> => {
    return verifyPasswordResetCode(auth, oobCode);
  }, []);

  const confirmNewPassword = useCallback(
    async (oobCode: string, newPassword: string): Promise<void> => {
      await confirmPasswordReset(auth, oobCode, newPassword);
    },
    []
  );

  const applyVerificationCode = useCallback(async (oobCode: string): Promise<void> => {
    await applyActionCode(auth, oobCode);
    if (auth.currentUser) {
      await reload(auth.currentUser);
      await auth.currentUser.getIdToken(true);
      setUser(auth.currentUser);
      setAuthVersion((v) => v + 1);
    }
  }, []);

  const updateProfileData = useCallback(
    async (input: UserProfileUpdateInput): Promise<void> => {
      if (!auth.currentUser || !auth.currentUser.emailVerified) {
        throw new Error('You must be signed in with a verified email to update your profile.');
      }
      await ensureVerifiedUserProfile(auth.currentUser);
      await updateVerifiedUserProfile(auth.currentUser.uid, input);
      if (input.displayName && input.displayName.trim() !== auth.currentUser.displayName) {
        await updateProfile(auth.currentUser, { displayName: input.displayName.trim() });
      }
    },
    []
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authReady,
      profile,
      profileLoading,
      profileError,
      signUpWithEmail,
      signInWithEmail,
      signInWithGoogle,
      logout,
      resendVerificationEmail,
      refreshCurrentUser,
      requestPasswordReset,
      verifyResetCode,
      confirmNewPassword,
      applyVerificationCode,
      updateProfileData,
    }),
    [
      user,
      authReady,
      profile,
      profileLoading,
      profileError,
      signUpWithEmail,
      signInWithEmail,
      signInWithGoogle,
      logout,
      resendVerificationEmail,
      refreshCurrentUser,
      requestPasswordReset,
      verifyResetCode,
      confirmNewPassword,
      applyVerificationCode,
      updateProfileData,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}

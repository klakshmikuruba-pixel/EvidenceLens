export type ExperienceLevel = '' | 'student' | 'fresher' | 'entry_level';
export type RemotePreference = '' | 'any' | 'remote' | 'hybrid' | 'onsite';
export type JobTypeOption = 'internship' | 'fresher' | 'entry_level';

export interface AuthSessionSnapshot {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export type ProtectedAccessDecision =
  | 'loading'
  | 'redirect_login'
  | 'redirect_verify'
  | 'allow';

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  emailVerified: boolean;
  targetRole: string;
  experienceLevel: ExperienceLevel;
  preferredLocations: string[];
  preferredJobTypes: JobTypeOption[];
  remotePreference: RemotePreference;
  onboardingCompleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfileUpdateInput {
  displayName?: string;
  targetRole?: string;
  experienceLevel?: ExperienceLevel;
  preferredLocations?: string[];
  preferredJobTypes?: JobTypeOption[];
  remotePreference?: RemotePreference;
  onboardingCompleted?: boolean;
}

export const PROFILE_CONSTRAINTS = {
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 80,
  TARGET_ROLE_MAX: 100,
  LOCATION_ITEM_MAX: 80,
  LOCATIONS_MAX_ITEMS: 10,
  JOB_TYPES_MAX_ITEMS: 5,
  EXPERIENCE_LEVELS: ['', 'student', 'fresher', 'entry_level'] as const,
  REMOTE_PREFERENCES: ['', 'any', 'remote', 'hybrid', 'onsite'] as const,
  JOB_TYPES: ['internship', 'fresher', 'entry_level'] as const,
  ID_PATTERN: /^[a-zA-Z0-9_-]{1,128}$/,
};

/**
 * Pure route-protection evaluator ensuring unauthenticated users go to /login
 * and authenticated-but-unverified users are strictly blocked at /verify-email.
 */
export function evaluateProtectedAccess(
  authReady: boolean,
  user: AuthSessionSnapshot | null
): ProtectedAccessDecision {
  if (!authReady) {
    return 'loading';
  }
  if (!user) {
    return 'redirect_login';
  }
  if (!user.emailVerified) {
    return 'redirect_verify';
  }
  return 'allow';
}

export function extractFirebaseErrorCode(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
  ) {
    return (error as { code: string }).code;
  }
  return 'unknown';
}

export function isContinueUriError(error: unknown): boolean {
  const code = extractFirebaseErrorCode(error);
  return code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri';
}

export function mapFirebaseAuthError(error: unknown, projectId?: string): string {
  const code = extractFirebaseErrorCode(error);
  const projectHint = projectId ? ` (${projectId})` : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Double-check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Log in or reset your password instead.';
    case 'auth/weak-password':
      return 'Password does not meet security requirements. Use at least 8 characters with uppercase, lowercase, and a number.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support if you believe this is an error.';
    case 'auth/too-many-requests':
      return 'Too many attempts in a short period. Wait a few minutes before trying again.';
    case 'auth/expired-action-code':
      return 'This verification or password-reset link has expired. Request a new email below.';
    case 'auth/invalid-action-code':
      return 'This link is invalid or has already been used. Request a fresh link if needed.';
    case 'auth/operation-not-allowed':
      return `Email/Password authentication is not yet enabled in Firebase Console${projectHint}. Enable it under Authentication -> Sign-in method -> Email/Password.`;
    case 'auth/unauthorized-domain':
      return `This domain is not authorized in Firebase Console${projectHint}. Add it under Authentication -> Settings -> Authorized domains.`;
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
      return `The return link domain is not authorized in Firebase Console${projectHint}. Add this app domain under Authentication -> Settings -> Authorized domains.`;
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before completing authentication.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Allow popups for this site and try again.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Firebase Authentication. Check your connection and retry.';
    default:
      return error instanceof Error && error.message
        ? error.message
        : 'Authentication request failed. Please try again.';
  }
}

export function sanitizeStringList(raw: string[], maxItems: number, maxLen: number): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const trimmed = item.trim().slice(0, maxLen);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
    if (result.length >= maxItems) break;
  }
  return result;
}

export function sanitizeProfileUpdate(
  input: UserProfileUpdateInput
): { valid: true; data: UserProfileUpdateInput } | { valid: false; error: string } {
  const cleaned: UserProfileUpdateInput = {};

  if (input.displayName !== undefined) {
    const name = input.displayName.trim();
    if (name.length < PROFILE_CONSTRAINTS.DISPLAY_NAME_MIN) {
      return { valid: false, error: 'Display name cannot be empty.' };
    }
    if (name.length > PROFILE_CONSTRAINTS.DISPLAY_NAME_MAX) {
      return {
        valid: false,
        error: `Display name must be ${PROFILE_CONSTRAINTS.DISPLAY_NAME_MAX} characters or fewer.`,
      };
    }
    cleaned.displayName = name;
  }

  if (input.targetRole !== undefined) {
    const role = input.targetRole.trim();
    if (role.length > PROFILE_CONSTRAINTS.TARGET_ROLE_MAX) {
      return {
        valid: false,
        error: `Target role must be ${PROFILE_CONSTRAINTS.TARGET_ROLE_MAX} characters or fewer.`,
      };
    }
    cleaned.targetRole = role;
  }

  if (input.experienceLevel !== undefined) {
    if (!PROFILE_CONSTRAINTS.EXPERIENCE_LEVELS.includes(input.experienceLevel)) {
      return { valid: false, error: 'Invalid experience level selected.' };
    }
    cleaned.experienceLevel = input.experienceLevel;
  }

  if (input.remotePreference !== undefined) {
    if (!PROFILE_CONSTRAINTS.REMOTE_PREFERENCES.includes(input.remotePreference)) {
      return { valid: false, error: 'Invalid remote preference selected.' };
    }
    cleaned.remotePreference = input.remotePreference;
  }

  if (input.preferredLocations !== undefined) {
    cleaned.preferredLocations = sanitizeStringList(
      input.preferredLocations,
      PROFILE_CONSTRAINTS.LOCATIONS_MAX_ITEMS,
      PROFILE_CONSTRAINTS.LOCATION_ITEM_MAX
    );
  }

  if (input.preferredJobTypes !== undefined) {
    const validJobTypes = input.preferredJobTypes.filter((item): item is JobTypeOption =>
      (PROFILE_CONSTRAINTS.JOB_TYPES as readonly string[]).includes(item)
    );
    cleaned.preferredJobTypes = Array.from(new Set(validJobTypes)).slice(
      0,
      PROFILE_CONSTRAINTS.JOB_TYPES_MAX_ITEMS
    );
  }

  if (input.onboardingCompleted !== undefined) {
    cleaned.onboardingCompleted = Boolean(input.onboardingCompleted);
  }

  return { valid: true, data: cleaned };
}

import { isSafeHttpUrl, type RetentionMode } from './evidenceTypes.ts';

export const APPLICATION_STATUS_LIST = [
  'interested',
  'applied',
  'assessment',
  'interview',
  'offer',
  'rejected',
  'withdrawn',
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUS_LIST)[number];

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  interested: 'Interested',
  applied: 'Applied',
  assessment: 'Assessment',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

export const APPLICATION_STATUS_BADGE_CLASSES: Record<ApplicationStatus, string> = {
  interested: 'border-slate-300 bg-slate-100 text-slate-800',
  applied: 'border-blue-200 bg-blue-50 text-blue-800',
  assessment: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  interview: 'border-amber-200 bg-amber-50 text-amber-900',
  offer: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  rejected: 'border-red-200 bg-red-50 text-red-800',
  withdrawn: 'border-slate-300 bg-slate-50 text-slate-600',
};

export const IN_PROGRESS_APPLICATION_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
  'interested',
  'applied',
  'assessment',
  'interview',
]);

export const APPLICATION_CONSTRAINTS = {
  EXTERNAL_JOB_ID_MAX: 160,
  COMPANY_MIN: 1,
  COMPANY_MAX: 160,
  ROLE_MIN: 1,
  ROLE_MAX: 200,
  APPLICATION_URL_MAX: 1000,
  NOTES_MAX: 2000,
  DATE_MAX: 32,
  ID_PATTERN: /^[a-zA-Z0-9_-]{1,128}$/,
  ISO_DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
} as const;

export const ACTIVITY_CONSTRAINTS = {
  ACTION_MIN: 1,
  ACTION_MAX: 120,
  RELATED_ENTITY_MAX: 160,
} as const;

export interface StoredJobApplication {
  id: string;
  uid: string;
  externalJobId: string;
  company: string;
  role: string;
  applicationUrl: string;
  status: ApplicationStatus | 'saved';
  notes: string;
  nextFollowUpDate: string;
  appliedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ApplicationFormInput {
  externalJobId?: string;
  company: string;
  role: string;
  applicationUrl?: string;
  status: ApplicationStatus;
  notes?: string;
  nextFollowUpDate?: string;
  appliedAt?: string;
}

export interface SanitizedApplicationData {
  externalJobId: string;
  company: string;
  role: string;
  applicationUrl: string;
  status: ApplicationStatus;
  notes: string;
  nextFollowUpDate: string;
  appliedAt: string;
}

export interface ApplicationPrefillState {
  externalJobId?: string;
  company: string;
  role: string;
  applicationUrl: string;
  location?: string;
  sourceName?: string;
  fromSavedJob?: boolean;
}

export interface StoredActivityEvent {
  id: string;
  uid: string;
  action: string;
  relatedEntity: string;
  timestamp?: unknown;
}

export interface PrivacyPreferencesRecord {
  uid: string;
  defaultResumeRetention: RetentionMode;
  allowAiProcessingByDefault: boolean;
  recordActivityHistory: boolean;
  updatedAt?: unknown;
}

export interface PrivacyPreferencesInput {
  defaultResumeRetention: RetentionMode;
  allowAiProcessingByDefault: boolean;
  recordActivityHistory: boolean;
}

export const DEFAULT_PRIVACY_PREFERENCES: PrivacyPreferencesInput = {
  defaultResumeRetention: 'structured_only',
  allowAiProcessingByDefault: false,
  recordActivityHistory: true,
};

export interface PrivacyRuntimeSummary {
  rawResumeStoredOnServer: boolean;
  firebaseStorageUsed: boolean;
  piiRedactionBeforeAi: boolean;
  aiConfigured: boolean;
  adzunaConfigured: boolean;
  youtubeConfigured: boolean;
  analyticsOrAdTracking: boolean;
  supportedControls: string[];
  notImplementedControls: string[];
}

export function normalizeApplicationStatus(raw: string | undefined | null): ApplicationStatus {
  const cleaned = String(raw || '').trim().toLowerCase();
  if (cleaned === 'saved') return 'interested';
  if ((APPLICATION_STATUS_LIST as readonly string[]).includes(cleaned)) {
    return cleaned as ApplicationStatus;
  }
  return 'interested';
}

export function isValidIsoDateString(value: string): boolean {
  if (!value) return true;
  if (!APPLICATION_CONSTRAINTS.ISO_DATE_PATTERN.test(value)) return false;
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeApplicationInput(
  input: Partial<ApplicationFormInput>
):
  | { valid: true; data: SanitizedApplicationData }
  | { valid: false; error: string; fieldErrors: Partial<Record<keyof ApplicationFormInput, string>> } {
  const fieldErrors: Partial<Record<keyof ApplicationFormInput, string>> = {};

  const role = String(input.role || '').trim();
  const company = String(input.company || '').trim();
  const rawExternalJobId = String(input.externalJobId || '').trim();
  const rawUrl = String(input.applicationUrl || '').trim();
  const rawStatus = String(input.status || '').trim().toLowerCase();
  const notes = String(input.notes || '').trim();
  const appliedAt = String(input.appliedAt || '').trim();
  const nextFollowUpDate = String(input.nextFollowUpDate || '').trim();

  if (role.length < APPLICATION_CONSTRAINTS.ROLE_MIN) {
    fieldErrors.role = 'Job title is required.';
  } else if (role.length > APPLICATION_CONSTRAINTS.ROLE_MAX) {
    fieldErrors.role = `Job title must be ${APPLICATION_CONSTRAINTS.ROLE_MAX} characters or fewer.`;
  }

  if (company.length < APPLICATION_CONSTRAINTS.COMPANY_MIN) {
    fieldErrors.company = 'Company name is required.';
  } else if (company.length > APPLICATION_CONSTRAINTS.COMPANY_MAX) {
    fieldErrors.company = `Company name must be ${APPLICATION_CONSTRAINTS.COMPANY_MAX} characters or fewer.`;
  }

  if (rawUrl) {
    if (rawUrl.length > APPLICATION_CONSTRAINTS.APPLICATION_URL_MAX) {
      fieldErrors.applicationUrl = `Job URL must be ${APPLICATION_CONSTRAINTS.APPLICATION_URL_MAX} characters or fewer.`;
    } else if (!isSafeHttpUrl(rawUrl)) {
      fieldErrors.applicationUrl = 'Job URL must start with https:// or http://.';
    }
  }

  if (!(APPLICATION_STATUS_LIST as readonly string[]).includes(rawStatus)) {
    fieldErrors.status = 'Select a valid application status.';
  }

  if (notes.length > APPLICATION_CONSTRAINTS.NOTES_MAX) {
    fieldErrors.notes = `Notes must be ${APPLICATION_CONSTRAINTS.NOTES_MAX} characters or fewer.`;
  }

  if (appliedAt && !isValidIsoDateString(appliedAt)) {
    fieldErrors.appliedAt = 'Application date must be a valid YYYY-MM-DD date.';
  }

  if (nextFollowUpDate && !isValidIsoDateString(nextFollowUpDate)) {
    fieldErrors.nextFollowUpDate = 'Follow-up date must be a valid YYYY-MM-DD date.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    const firstMessage = Object.values(fieldErrors)[0] || 'Please check the application fields.';
    return { valid: false, error: firstMessage, fieldErrors };
  }

  const externalJobId = rawExternalJobId
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, APPLICATION_CONSTRAINTS.EXTERNAL_JOB_ID_MAX);

  return {
    valid: true,
    data: {
      externalJobId,
      company: company.slice(0, APPLICATION_CONSTRAINTS.COMPANY_MAX),
      role: role.slice(0, APPLICATION_CONSTRAINTS.ROLE_MAX),
      applicationUrl: rawUrl.slice(0, APPLICATION_CONSTRAINTS.APPLICATION_URL_MAX),
      status: rawStatus as ApplicationStatus,
      notes: notes.slice(0, APPLICATION_CONSTRAINTS.NOTES_MAX),
      nextFollowUpDate: nextFollowUpDate.slice(0, APPLICATION_CONSTRAINTS.DATE_MAX),
      appliedAt: appliedAt.slice(0, APPLICATION_CONSTRAINTS.DATE_MAX),
    },
  };
}

export function sanitizePrivacyPreferencesInput(
  input: Partial<PrivacyPreferencesInput>
): { valid: true; data: PrivacyPreferencesInput } | { valid: false; error: string } {
  const retention = input.defaultResumeRetention;
  if (retention !== 'structured_only' && retention !== 'include_redacted_text') {
    return { valid: false, error: 'Invalid default resume retention mode.' };
  }

  return {
    valid: true,
    data: {
      defaultResumeRetention: retention,
      allowAiProcessingByDefault: Boolean(input.allowAiProcessingByDefault),
      recordActivityHistory: Boolean(input.recordActivityHistory),
    },
  };
}

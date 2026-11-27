import { isSafeHttpUrl, sanitizeBoundedList } from './evidenceTypes.ts';

export type JobProviderId = 'greenhouse' | 'lever' | 'remotive' | 'arbeitnow' | 'adzuna_in';

export type JobSortOption = 'relevance' | 'newest' | 'company_asc';

export type JobTypeFilter = '' | 'full_time' | 'internship' | 'contract' | 'part_time';

export type ExperienceLevelFilter = '' | 'internship' | 'entry_level' | 'mid_level' | 'senior';

export type ProviderScopeFilter =
  | 'all'
  | 'direct_ats'
  | 'remotive'
  | 'arbeitnow'
  | 'adzuna_in';

export const SAVED_JOB_CONSTRAINTS = {
  PROVIDER_MAX: 60,
  SOURCE_NAME_MAX: 120,
  EXTERNAL_ID_MAX: 160,
  TITLE_MAX: 200,
  COMPANY_MAX: 160,
  LOCATION_MAX: 160,
  JOB_TYPE_MAX: 60,
  EXPERIENCE_LEVEL_MAX: 60,
  REQUIRED_SKILLS_MAX_ITEMS: 25,
  SKILL_ITEM_MAX: 80,
  DESCRIPTION_SNIPPET_MAX: 1000,
  APPLICATION_URL_MAX: 1000,
  RETRIEVED_AT_MAX: 64,
  ID_PATTERN: /^[a-zA-Z0-9_-]{1,128}$/,
} as const;

export const JOB_TYPE_LABELS: Record<string, string> = {
  full_time: 'Full-time',
  internship: 'Internship',
  contract: 'Contract',
  part_time: 'Part-time',
};

export const EXPERIENCE_LEVEL_LABELS: Record<string, string> = {
  internship: 'Internship',
  entry_level: 'Entry level / Fresher',
  mid_level: 'Mid level',
  senior: 'Senior / Staff',
};

export interface NormalizedJob {
  id: string;
  provider: JobProviderId;
  sourceName: string;
  externalJobId: string;
  title: string;
  company: string;
  companySlug: string;
  location: string;
  remote: boolean;
  jobType: string;
  experienceLevel: string;
  requiredSkills: string[];
  descriptionSnippet: string;
  descriptionText: string;
  salaryText: string;
  applicationUrl: string;
  canonicalUrl: string;
  postedAt: string | null;
  retrievedAt: string;
}

export interface ProviderQueryStatus {
  provider: JobProviderId;
  label: string;
  status: 'ok' | 'error' | 'not_configured';
  providerReportedTotal: number | null;
  fetchedCount: number;
  retrievedAt: string;
  cached: boolean;
  errorMessage?: string;
  supportedFilters: string[];
}

export interface JobSearchMetrics {
  providerReportedTotal: number | null;
  providerReportedTotalNote: string;
  fetchedCount: number;
  uniqueCount: number;
  duplicatesRemoved: number;
  filteredCount: number;
  returnedCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface JobSearchAppliedFilters {
  q: string;
  company: string;
  location: string;
  jobType: JobTypeFilter;
  experienceLevel: ExperienceLevelFilter;
  skills: string[];
  provider: ProviderScopeFilter;
  sort: JobSortOption;
}

export interface JobSearchResponse {
  jobs: NormalizedJob[];
  metrics: JobSearchMetrics;
  providers: ProviderQueryStatus[];
  retrievedAt: string;
  appliedFilters: JobSearchAppliedFilters;
}

export interface CompanyDirectoryItem {
  slug: string;
  name: string;
  sourceType: 'greenhouse' | 'lever' | 'board_aggregated';
  sourceName: string;
  boardUrl: string;
  openingsCount: number | null;
  indiaOrRemoteCount: number | null;
  sampleLocations: string[];
  retrievedAt: string;
  status: 'ok' | 'error';
  errorMessage?: string;
}

export interface CompaniesSearchResponse {
  companies: CompanyDirectoryItem[];
  totalMatched: number;
  providers: ProviderQueryStatus[];
  retrievedAt: string;
  query: string;
}

export interface CompanyJobsResponse extends JobSearchResponse {
  company: {
    slug: string;
    name: string;
    sourceName: string;
    boardUrl: string;
    directBoard: boolean;
  };
}

export interface JobProvidersSummary {
  adzunaConfigured: boolean;
  directAtsCompanyCount: number;
  activeProviders: Array<{
    id: JobProviderId;
    name: string;
    configured: boolean;
    suppliesTotalCount: boolean;
    supportedFilters: string[];
    setupNote?: string;
  }>;
}

export interface StoredSavedJob {
  id: string;
  uid: string;
  provider: string;
  sourceName: string;
  externalJobId: string;
  title: string;
  company: string;
  location: string;
  jobType: string;
  experienceLevel: string;
  requiredSkills: string[];
  descriptionSnippet: string;
  applicationUrl: string;
  retrievedAt: string;
  savedAt?: unknown;
}

export function slugifyCompanyName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'company';
}

export function isListingStale(retrievedAtIso: string, maxAgeHours = 24): boolean {
  if (!retrievedAtIso) return true;
  const parsedMs = Date.parse(retrievedAtIso);
  if (Number.isNaN(parsedMs)) return true;
  const ageMs = Date.now() - parsedMs;
  return ageMs > maxAgeHours * 60 * 60 * 1000;
}

export function formatTimestampReadable(isoOrUnknown: string | null | undefined): string {
  if (!isoOrUnknown) return 'Not supplied by provider';
  const parsedMs = Date.parse(isoOrUnknown);
  if (Number.isNaN(parsedMs)) return 'Not supplied by provider';
  return new Date(parsedMs).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function sanitizeSavedJobForStorage(
  uid: string,
  job: NormalizedJob
): { valid: true; docId: string; data: Omit<StoredSavedJob, 'id' | 'savedAt'> } | { valid: false; error: string } {
  const docId = job.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (!SAVED_JOB_CONSTRAINTS.ID_PATTERN.test(docId)) {
    return { valid: false, error: 'Invalid job identifier.' };
  }

  const title = job.title.trim().slice(0, SAVED_JOB_CONSTRAINTS.TITLE_MAX);
  const company = job.company.trim().slice(0, SAVED_JOB_CONSTRAINTS.COMPANY_MAX);
  const provider = job.provider.trim().slice(0, SAVED_JOB_CONSTRAINTS.PROVIDER_MAX);
  const sourceName = job.sourceName.trim().slice(0, SAVED_JOB_CONSTRAINTS.SOURCE_NAME_MAX);
  const externalJobId = job.externalJobId.trim().slice(0, SAVED_JOB_CONSTRAINTS.EXTERNAL_ID_MAX);

  if (!title || !company || !provider || !sourceName || !externalJobId) {
    return { valid: false, error: 'Job listing is missing required title, company, or source fields.' };
  }

  const appUrl = job.applicationUrl.trim();
  const safeUrl =
    appUrl && isSafeHttpUrl(appUrl)
      ? appUrl.slice(0, SAVED_JOB_CONSTRAINTS.APPLICATION_URL_MAX)
      : '';

  return {
    valid: true,
    docId,
    data: {
      uid,
      provider,
      sourceName,
      externalJobId,
      title,
      company,
      location: job.location.trim().slice(0, SAVED_JOB_CONSTRAINTS.LOCATION_MAX),
      jobType: job.jobType.trim().slice(0, SAVED_JOB_CONSTRAINTS.JOB_TYPE_MAX),
      experienceLevel: job.experienceLevel.trim().slice(0, SAVED_JOB_CONSTRAINTS.EXPERIENCE_LEVEL_MAX),
      requiredSkills: sanitizeBoundedList(
        job.requiredSkills,
        SAVED_JOB_CONSTRAINTS.REQUIRED_SKILLS_MAX_ITEMS,
        SAVED_JOB_CONSTRAINTS.SKILL_ITEM_MAX
      ),
      descriptionSnippet: job.descriptionSnippet
        .trim()
        .slice(0, SAVED_JOB_CONSTRAINTS.DESCRIPTION_SNIPPET_MAX),
      applicationUrl: safeUrl,
      retrievedAt: job.retrievedAt.trim().slice(0, SAVED_JOB_CONSTRAINTS.RETRIEVED_AT_MAX),
    },
  };
}

import {
  DEFAULT_BROAD_SEARCH_BOARD_SLUGS,
  VERIFIED_COMPANY_BOARDS,
  findCompanyBoardBySlug,
  findMatchingCompanyBoards,
  type VerifiedCompanyBoard,
} from './companyRegistry.ts';
import {
  buildDescriptionSnippet,
  canonicalizeJobUrl,
  deduplicateJobs,
  extractJobSkills,
  filterAndSortJobs,
  makeSafeJobDocId,
  normalizeExperienceLevel,
  normalizeJobType,
  paginateJobs,
  stripHtmlToPlainText,
} from './jobNormalizer.ts';
import {
  slugifyCompanyName,
  type CompaniesSearchResponse,
  type CompanyDirectoryItem,
  type CompanyJobsResponse,
  type ExperienceLevelFilter,
  type JobProviderId,
  type JobProvidersSummary,
  type JobSearchMetrics,
  type JobSearchResponse,
  type JobSortOption,
  type JobTypeFilter,
  type NormalizedJob,
  type ProviderQueryStatus,
  type ProviderScopeFilter,
} from '../../src/lib/jobTypes.ts';

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const FETCH_TIMEOUT_MS = 9000;

interface CacheEntry<T> {
  expiresAt: number;
  retrievedAt: string;
  value: T;
}

const providerCache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string, forceRefresh: boolean): { value: T; retrievedAt: string } | null {
  if (forceRefresh) return null;
  const hit = providerCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    providerCache.delete(key);
    return null;
  }
  return { value: hit.value as T, retrievedAt: hit.retrievedAt };
}

function setCached<T>(key: string, value: T, retrievedAt: string): void {
  // Keep in-memory cache bounded
  if (providerCache.size > 80) {
    const oldestKey = providerCache.keys().next().value;
    if (oldestKey) providerCache.delete(oldestKey);
  }
  providerCache.set(key, {
    value,
    retrievedAt,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

export function clearJobProviderCache(): void {
  providerCache.clear();
}

export function isAdzunaConfigured(): boolean {
  const appId = (process.env.ADZUNA_APP_ID || '').trim();
  const appKey = (process.env.ADZUNA_APP_KEY || '').trim();
  return Boolean(appId && appKey && appId.length >= 4 && appKey.length >= 8);
}

export function getJobProvidersSummary(): JobProvidersSummary {
  const adzunaReady = isAdzunaConfigured();
  return {
    adzunaConfigured: adzunaReady,
    directAtsCompanyCount: VERIFIED_COMPANY_BOARDS.length,
    activeProviders: [
      {
        id: 'greenhouse',
        name: 'Greenhouse Official Public Job Boards',
        configured: true,
        suppliesTotalCount: true,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
      {
        id: 'lever',
        name: 'Lever Official Public Postings API',
        configured: true,
        suppliesTotalCount: true,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
      {
        id: 'remotive',
        name: 'Remotive Official Public Jobs API',
        configured: true,
        suppliesTotalCount: true,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
      {
        id: 'arbeitnow',
        name: 'Arbeitnow Official Job Board API',
        configured: true,
        suppliesTotalCount: false,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
      {
        id: 'adzuna_in',
        name: 'Adzuna India Jobs API',
        configured: adzunaReady,
        suppliesTotalCount: true,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
        setupNote: adzunaReady
          ? undefined
          : 'Configure ADZUNA_APP_ID and ADZUNA_APP_KEY in server Secrets to include Adzuna India listings.',
      },
    ],
  };
}

interface ProviderFetchBatch {
  status: ProviderQueryStatus;
  jobs: NormalizedJob[];
}

function parseIsoOrNull(raw: unknown): string | null {
  if (!raw) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw < 1e12 ? raw * 1000 : raw;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof raw === 'string') {
    const ms = Date.parse(raw);
    return Number.isNaN(ms) ? null : new Date(ms).toISOString();
  }
  return null;
}

function isIndiaOrRemoteLocation(location: string, remote: boolean): boolean {
  if (remote) return true;
  return /india|bengaluru|bangalore|hyderabad|pune|mumbai|chennai|delhi|noida|gurgaon|gurugram|kolkata|remote|anywhere|worldwide/i.test(
    location
  );
}

/**
 * Fetches live openings from a verified Greenhouse public job board.
 */
async function fetchGreenhouseBoard(
  board: VerifiedCompanyBoard,
  includeContent: boolean,
  forceRefresh: boolean
): Promise<ProviderFetchBatch> {
  const cacheKey = `gh:${board.boardToken}:${includeContent ? 'full' : 'lite'}`;
  const cached = getCached<{ jobs: NormalizedJob[]; total: number }>(cacheKey, forceRefresh);
  if (cached) {
    return {
      jobs: cached.value.jobs,
      status: {
        provider: 'greenhouse',
        label: `Greenhouse (${board.name})`,
        status: 'ok',
        providerReportedTotal: cached.value.total,
        fetchedCount: cached.value.jobs.length,
        retrievedAt: cached.retrievedAt,
        cached: true,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
    };
  }

  const retrievedAt = new Date().toISOString();
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.boardToken)}/jobs${
    includeContent ? '?content=true' : ''
  }`;

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'EvidenceLens/1.0 (Career Evidence Platform)' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      meta?: { total?: number };
      jobs?: Array<{
        id?: number | string;
        title?: string;
        absolute_url?: string;
        location?: { name?: string };
        updated_at?: string;
        first_published?: string;
        content?: string;
        departments?: Array<{ name?: string }>;
      }>;
    };

    const rawJobs = Array.isArray(json.jobs) ? json.jobs : [];
    const totalReported =
      typeof json.meta?.total === 'number' ? json.meta.total : rawJobs.length;

    const jobs: NormalizedJob[] = [];
    for (const item of rawJobs) {
      const title = String(item.title || '').trim();
      const externalJobId = String(item.id || '').trim();
      const canonicalUrl = canonicalizeJobUrl(String(item.absolute_url || ''));
      if (!title || !externalJobId || !canonicalUrl) continue;

      const location = String(item.location?.name || '').trim() || 'Location not specified';
      const remote = /\b(?:remote|anywhere|worldwide|distributed)\b/i.test(location);
      const plainDesc = stripHtmlToPlainText(String(item.content || '')).slice(0, 6000);
      const deptNames = (item.departments || [])
        .map((d) => String(d.name || '').trim())
        .filter(Boolean);
      const requiredSkills = extractJobSkills(title, plainDesc, deptNames);

      jobs.push({
        id: makeSafeJobDocId('greenhouse', `${board.slug}_${externalJobId}`),
        provider: 'greenhouse',
        sourceName: `Greenhouse API (${board.name})`,
        externalJobId: `${board.slug}:${externalJobId}`,
        title,
        company: board.name,
        companySlug: board.slug,
        location,
        remote,
        jobType: normalizeJobType('', title),
        experienceLevel: normalizeExperienceLevel('', title),
        requiredSkills,
        descriptionSnippet: buildDescriptionSnippet(
          plainDesc || `${title} at ${board.name} (${location}).`
        ),
        descriptionText: plainDesc,
        salaryText: '',
        applicationUrl: canonicalUrl,
        canonicalUrl,
        postedAt: parseIsoOrNull(item.first_published || item.updated_at),
        retrievedAt,
      });
    }

    setCached(cacheKey, { jobs, total: totalReported }, retrievedAt);

    return {
      jobs,
      status: {
        provider: 'greenhouse',
        label: `Greenhouse (${board.name})`,
        status: 'ok',
        providerReportedTotal: totalReported,
        fetchedCount: jobs.length,
        retrievedAt,
        cached: false,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
    };
  } catch (err) {
    return {
      jobs: [],
      status: {
        provider: 'greenhouse',
        label: `Greenhouse (${board.name})`,
        status: 'error',
        providerReportedTotal: null,
        fetchedCount: 0,
        retrievedAt,
        cached: false,
        errorMessage: err instanceof Error ? err.message : 'Unable to reach Greenhouse API',
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
    };
  }
}

/**
 * Fetches live openings from a verified Lever public postings API.
 */
async function fetchLeverBoard(
  board: VerifiedCompanyBoard,
  forceRefresh: boolean
): Promise<ProviderFetchBatch> {
  const cacheKey = `lever:${board.boardToken}`;
  const cached = getCached<{ jobs: NormalizedJob[]; total: number }>(cacheKey, forceRefresh);
  if (cached) {
    return {
      jobs: cached.value.jobs,
      status: {
        provider: 'lever',
        label: `Lever (${board.name})`,
        status: 'ok',
        providerReportedTotal: cached.value.total,
        fetchedCount: cached.value.jobs.length,
        retrievedAt: cached.retrievedAt,
        cached: true,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
    };
  }

  const retrievedAt = new Date().toISOString();
  const url = `https://api.lever.co/v0/postings/${encodeURIComponent(board.boardToken)}?mode=json`;

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'EvidenceLens/1.0 (Career Evidence Platform)' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const rawList = (await res.json()) as Array<{
      id?: string;
      text?: string;
      hostedUrl?: string;
      applyUrl?: string;
      createdAt?: number;
      descriptionPlain?: string;
      description?: string;
      additionalPlain?: string;
      workplaceType?: string;
      categories?: {
        location?: string;
        commitment?: string;
        team?: string;
        department?: string;
      };
    }>;

    const postings = Array.isArray(rawList) ? rawList : [];
    const jobs: NormalizedJob[] = [];

    for (const item of postings) {
      const title = String(item.text || '').trim();
      const externalJobId = String(item.id || '').trim();
      const canonicalUrl = canonicalizeJobUrl(String(item.hostedUrl || item.applyUrl || ''));
      if (!title || !externalJobId || !canonicalUrl) continue;

      const location =
        String(item.categories?.location || '').trim() || 'Location not specified';
      const workplace = String(item.workplaceType || '').toLowerCase();
      const remote =
        workplace === 'remote' || /\b(?:remote|anywhere|worldwide)\b/i.test(location);
      const plainDesc = (
        item.descriptionPlain
          ? `${item.descriptionPlain}\n${item.additionalPlain || ''}`
          : stripHtmlToPlainText(String(item.description || ''))
      )
        .trim()
        .slice(0, 6000);

      const tags = [item.categories?.team || '', item.categories?.department || ''].filter(Boolean);
      const requiredSkills = extractJobSkills(title, plainDesc, tags);

      jobs.push({
        id: makeSafeJobDocId('lever', `${board.slug}_${externalJobId}`),
        provider: 'lever',
        sourceName: `Lever API (${board.name})`,
        externalJobId: `${board.slug}:${externalJobId}`,
        title,
        company: board.name,
        companySlug: board.slug,
        location,
        remote,
        jobType: normalizeJobType(String(item.categories?.commitment || ''), title),
        experienceLevel: normalizeExperienceLevel('', title),
        requiredSkills,
        descriptionSnippet: buildDescriptionSnippet(
          plainDesc || `${title} at ${board.name} (${location}).`
        ),
        descriptionText: plainDesc,
        salaryText: '',
        applicationUrl: canonicalUrl,
        canonicalUrl,
        postedAt: parseIsoOrNull(item.createdAt),
        retrievedAt,
      });
    }

    setCached(cacheKey, { jobs, total: postings.length }, retrievedAt);

    return {
      jobs,
      status: {
        provider: 'lever',
        label: `Lever (${board.name})`,
        status: 'ok',
        providerReportedTotal: postings.length,
        fetchedCount: jobs.length,
        retrievedAt,
        cached: false,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
    };
  } catch (err) {
    return {
      jobs: [],
      status: {
        provider: 'lever',
        label: `Lever (${board.name})`,
        status: 'error',
        providerReportedTotal: null,
        fetchedCount: 0,
        retrievedAt,
        cached: false,
        errorMessage: err instanceof Error ? err.message : 'Unable to reach Lever API',
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
    };
  }
}

/**
 * Fetches live software jobs from Remotive Official Public API.
 */
async function fetchRemotiveJobs(
  searchQuery: string,
  companyQuery: string,
  forceRefresh: boolean
): Promise<ProviderFetchBatch> {
  const params = new URLSearchParams();
  if (companyQuery.trim()) {
    params.set('company_name', companyQuery.trim());
  } else if (searchQuery.trim()) {
    params.set('search', searchQuery.trim());
  } else {
    params.set('category', 'software-dev');
  }
  params.set('limit', '100');

  const cacheKey = `remotive:${params.toString()}`;
  const cached = getCached<{ jobs: NormalizedJob[]; total: number | null }>(cacheKey, forceRefresh);
  if (cached) {
    return {
      jobs: cached.value.jobs,
      status: {
        provider: 'remotive',
        label: 'Remotive',
        status: 'ok',
        providerReportedTotal: cached.value.total,
        fetchedCount: cached.value.jobs.length,
        retrievedAt: cached.retrievedAt,
        cached: true,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
    };
  }

  const retrievedAt = new Date().toISOString();
  const url = `https://remotive.com/api/remote-jobs?${params.toString()}`;

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'EvidenceLens/1.0 (Career Evidence Platform)' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      'job-count'?: number;
      'total-job-count'?: number;
      jobs?: Array<{
        id?: number | string;
        url?: string;
        title?: string;
        company_name?: string;
        category?: string;
        tags?: string[];
        job_type?: string;
        publication_date?: string;
        candidate_required_location?: string;
        salary?: string;
        description?: string;
      }>;
    };

    const rawJobs = Array.isArray(json.jobs) ? json.jobs : [];
    const reportedTotal =
      typeof json['total-job-count'] === 'number'
        ? json['total-job-count']
        : typeof json['job-count'] === 'number'
          ? json['job-count']
          : null;

    const jobs: NormalizedJob[] = [];
    for (const item of rawJobs) {
      const title = String(item.title || '').trim();
      const company = String(item.company_name || '').trim();
      const externalJobId = String(item.id || '').trim();
      const canonicalUrl = canonicalizeJobUrl(String(item.url || ''));
      if (!title || !company || !externalJobId || !canonicalUrl) continue;

      const location =
        String(item.candidate_required_location || '').trim() || 'Remote (unspecified region)';
      const plainDesc = stripHtmlToPlainText(String(item.description || '')).slice(0, 6000);
      const tags = Array.isArray(item.tags) ? item.tags.map(String) : [];
      const requiredSkills = extractJobSkills(title, plainDesc, tags);
      const matchedBoard = findCompanyBoardBySlug(company);

      jobs.push({
        id: makeSafeJobDocId('remotive', externalJobId),
        provider: 'remotive',
        sourceName: 'Remotive',
        externalJobId,
        title,
        company,
        companySlug: matchedBoard ? matchedBoard.slug : slugifyCompanyName(company),
        location,
        remote: true,
        jobType: normalizeJobType(String(item.job_type || ''), title),
        experienceLevel: normalizeExperienceLevel('', title),
        requiredSkills,
        descriptionSnippet: buildDescriptionSnippet(plainDesc || `${title} at ${company}.`),
        descriptionText: plainDesc,
        salaryText: String(item.salary || '').trim(),
        applicationUrl: canonicalUrl,
        canonicalUrl,
        postedAt: parseIsoOrNull(item.publication_date),
        retrievedAt,
      });
    }

    setCached(cacheKey, { jobs, total: reportedTotal }, retrievedAt);

    return {
      jobs,
      status: {
        provider: 'remotive',
        label: 'Remotive',
        status: 'ok',
        providerReportedTotal: reportedTotal,
        fetchedCount: jobs.length,
        retrievedAt,
        cached: false,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
    };
  } catch (err) {
    return {
      jobs: [],
      status: {
        provider: 'remotive',
        label: 'Remotive',
        status: 'error',
        providerReportedTotal: null,
        fetchedCount: 0,
        retrievedAt,
        cached: false,
        errorMessage: err instanceof Error ? err.message : 'Unable to reach Remotive API',
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
    };
  }
}

/**
 * Fetches live jobs from Arbeitnow Official Public Job Board API.
 * Note: Arbeitnow does NOT supply a global total job count — providerReportedTotal is strictly null.
 */
async function fetchArbeitnowJobs(forceRefresh: boolean): Promise<ProviderFetchBatch> {
  const cacheKey = 'arbeitnow:page1';
  const cached = getCached<{ jobs: NormalizedJob[] }>(cacheKey, forceRefresh);
  if (cached) {
    return {
      jobs: cached.value.jobs,
      status: {
        provider: 'arbeitnow',
        label: 'Arbeitnow',
        status: 'ok',
        providerReportedTotal: null,
        fetchedCount: cached.value.jobs.length,
        retrievedAt: cached.retrievedAt,
        cached: true,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
    };
  }

  const retrievedAt = new Date().toISOString();
  const url = 'https://www.arbeitnow.com/api/job-board-api?page=1';

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'EvidenceLens/1.0 (Career Evidence Platform)' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      data?: Array<{
        slug?: string;
        company_name?: string;
        title?: string;
        description?: string;
        remote?: boolean;
        url?: string;
        tags?: string[];
        job_types?: string[];
        location?: string;
        created_at?: number;
      }>;
    };

    const rawJobs = Array.isArray(json.data) ? json.data : [];
    const jobs: NormalizedJob[] = [];

    for (const item of rawJobs) {
      const title = String(item.title || '').trim();
      const company = String(item.company_name || '').trim();
      const externalJobId = String(item.slug || '').trim();
      const canonicalUrl = canonicalizeJobUrl(String(item.url || ''));
      if (!title || !company || !externalJobId || !canonicalUrl) continue;

      const location = String(item.location || '').trim() || 'Location not specified';
      const remote = Boolean(item.remote) || /\bremote\b/i.test(location);
      const plainDesc = stripHtmlToPlainText(String(item.description || '')).slice(0, 6000);
      const tags = Array.isArray(item.tags) ? item.tags.map(String) : [];
      const jobTypesRaw = Array.isArray(item.job_types) ? item.job_types.join(' ') : '';
      const requiredSkills = extractJobSkills(title, plainDesc, tags);
      const matchedBoard = findCompanyBoardBySlug(company);

      jobs.push({
        id: makeSafeJobDocId('arbeitnow', externalJobId),
        provider: 'arbeitnow',
        sourceName: 'Arbeitnow',
        externalJobId,
        title,
        company,
        companySlug: matchedBoard ? matchedBoard.slug : slugifyCompanyName(company),
        location,
        remote,
        jobType: normalizeJobType(jobTypesRaw, title),
        experienceLevel: normalizeExperienceLevel(tags.join(' '), title),
        requiredSkills,
        descriptionSnippet: buildDescriptionSnippet(plainDesc || `${title} at ${company}.`),
        descriptionText: plainDesc,
        salaryText: '',
        applicationUrl: canonicalUrl,
        canonicalUrl,
        postedAt: parseIsoOrNull(item.created_at),
        retrievedAt,
      });
    }

    setCached(cacheKey, { jobs }, retrievedAt);

    return {
      jobs,
      status: {
        provider: 'arbeitnow',
        label: 'Arbeitnow',
        status: 'ok',
        providerReportedTotal: null, // Arbeitnow API genuinely does not provide a total count
        fetchedCount: jobs.length,
        retrievedAt,
        cached: false,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
    };
  } catch (err) {
    return {
      jobs: [],
      status: {
        provider: 'arbeitnow',
        label: 'Arbeitnow',
        status: 'error',
        providerReportedTotal: null,
        fetchedCount: 0,
        retrievedAt,
        cached: false,
        errorMessage: err instanceof Error ? err.message : 'Unable to reach Arbeitnow API',
        supportedFilters: ['role', 'company', 'location', 'jobType', 'experienceLevel', 'skills'],
      },
    };
  }
}

/**
 * Fetches live Indian jobs from Adzuna Official API when ADZUNA_APP_ID & ADZUNA_APP_KEY are configured.
 */
async function fetchAdzunaIndiaJobs(
  params: {
    q: string;
    company: string;
    location: string;
    jobType: JobTypeFilter;
    sort: JobSortOption;
  },
  forceRefresh: boolean
): Promise<ProviderFetchBatch> {
  const retrievedAt = new Date().toISOString();
  if (!isAdzunaConfigured()) {
    return {
      jobs: [],
      status: {
        provider: 'adzuna_in',
        label: 'Adzuna India',
        status: 'not_configured',
        providerReportedTotal: null,
        fetchedCount: 0,
        retrievedAt,
        cached: false,
        errorMessage:
          'ADZUNA_APP_ID and ADZUNA_APP_KEY are not configured on the server. Add them in Secrets to include Adzuna India results.',
        supportedFilters: ['role', 'company', 'location', 'jobType', 'sort'],
      },
    };
  }

  const query = new URLSearchParams();
  query.set('app_id', process.env.ADZUNA_APP_ID!.trim());
  query.set('app_key', process.env.ADZUNA_APP_KEY!.trim());
  query.set('results_per_page', '50');
  if (params.q.trim()) query.set('what', params.q.trim());
  if (params.company.trim()) query.set('company', params.company.trim());
  if (params.location.trim() && params.location.trim().toLowerCase() !== 'remote') {
    query.set('where', params.location.trim());
  }
  if (params.jobType === 'full_time') query.set('full_time', '1');
  if (params.jobType === 'part_time') query.set('part_time', '1');
  if (params.jobType === 'contract') query.set('contract', '1');
  if (params.sort === 'newest') query.set('sort_by', 'date');

  const cacheKey = `adzuna_in:${params.q}:${params.company}:${params.location}:${params.jobType}:${params.sort}`;
  const cached = getCached<{ jobs: NormalizedJob[]; total: number | null }>(cacheKey, forceRefresh);
  if (cached) {
    return {
      jobs: cached.value.jobs,
      status: {
        provider: 'adzuna_in',
        label: 'Adzuna India',
        status: 'ok',
        providerReportedTotal: cached.value.total,
        fetchedCount: cached.value.jobs.length,
        retrievedAt: cached.retrievedAt,
        cached: true,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'sort'],
      },
    };
  }

  const url = `https://api.adzuna.com/v1/api/jobs/in/search/1?${query.toString()}`;

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'EvidenceLens/1.0 (Career Evidence Platform)' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      count?: number;
      results?: Array<{
        id?: string | number;
        title?: string;
        description?: string;
        redirect_url?: string;
        created?: string;
        contract_time?: string;
        contract_type?: string;
        salary_min?: number;
        salary_max?: number;
        company?: { display_name?: string };
        location?: { display_name?: string };
      }>;
    };

    const rawJobs = Array.isArray(json.results) ? json.results : [];
    const reportedTotal = typeof json.count === 'number' ? json.count : null;
    const jobs: NormalizedJob[] = [];

    for (const item of rawJobs) {
      const title = String(item.title || '').trim();
      const company = String(item.company?.display_name || '').trim() || 'Employer on Adzuna';
      const externalJobId = String(item.id || '').trim();
      const canonicalUrl = canonicalizeJobUrl(String(item.redirect_url || ''));
      if (!title || !externalJobId || !canonicalUrl) continue;

      const location = String(item.location?.display_name || '').trim() || 'India';
      const remote = /\bremote\b/i.test(`${location} ${title}`);
      const plainDesc = stripHtmlToPlainText(String(item.description || '')).slice(0, 6000);
      const requiredSkills = extractJobSkills(title, plainDesc);
      const salaryText =
        typeof item.salary_min === 'number' && typeof item.salary_max === 'number'
          ? `INR ${Math.round(item.salary_min).toLocaleString()} – ${Math.round(item.salary_max).toLocaleString()}`
          : '';
      const matchedBoard = findCompanyBoardBySlug(company);

      jobs.push({
        id: makeSafeJobDocId('adzuna_in', externalJobId),
        provider: 'adzuna_in',
        sourceName: 'Adzuna India',
        externalJobId,
        title,
        company,
        companySlug: matchedBoard ? matchedBoard.slug : slugifyCompanyName(company),
        location,
        remote,
        jobType: normalizeJobType(`${item.contract_time || ''} ${item.contract_type || ''}`, title),
        experienceLevel: normalizeExperienceLevel('', title),
        requiredSkills,
        descriptionSnippet: buildDescriptionSnippet(plainDesc || `${title} at ${company}.`),
        descriptionText: plainDesc,
        salaryText,
        applicationUrl: canonicalUrl,
        canonicalUrl,
        postedAt: parseIsoOrNull(item.created),
        retrievedAt,
      });
    }

    setCached(cacheKey, { jobs, total: reportedTotal }, retrievedAt);

    return {
      jobs,
      status: {
        provider: 'adzuna_in',
        label: 'Adzuna India',
        status: 'ok',
        providerReportedTotal: reportedTotal,
        fetchedCount: jobs.length,
        retrievedAt,
        cached: false,
        supportedFilters: ['role', 'company', 'location', 'jobType', 'sort'],
      },
    };
  } catch (err) {
    return {
      jobs: [],
      status: {
        provider: 'adzuna_in',
        label: 'Adzuna India',
        status: 'error',
        providerReportedTotal: null,
        fetchedCount: 0,
        retrievedAt,
        cached: false,
        errorMessage: err instanceof Error ? err.message : 'Unable to reach Adzuna API',
        supportedFilters: ['role', 'company', 'location', 'jobType', 'sort'],
      },
    };
  }
}

export function computeHonestMetrics(params: {
  providerStatuses: ProviderQueryStatus[];
  fetchedCount: number;
  uniqueCount: number;
  duplicatesRemoved: number;
  filteredCount: number;
  returnedCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}): JobSearchMetrics {
  const okProviders = params.providerStatuses.filter((p) => p.status === 'ok');
  const missingTotalProviders = okProviders.filter((p) => p.providerReportedTotal === null);
  const reportingProviders = okProviders.filter((p) => typeof p.providerReportedTotal === 'number');

  let providerReportedTotal: number | null = null;
  let providerReportedTotalNote = '';

  if (okProviders.length === 0) {
    providerReportedTotal = null;
    providerReportedTotalNote = 'No connected provider returned live results for this query.';
  } else if (missingTotalProviders.length === 0) {
    providerReportedTotal = reportingProviders.reduce(
      (sum, p) => sum + (p.providerReportedTotal ?? 0),
      0
    );
    providerReportedTotalNote = `Exact sum of totals reported by ${reportingProviders.length} live provider endpoint${
      reportingProviders.length === 1 ? '' : 's'
    } before cross-provider deduplication.`;
  } else if (reportingProviders.length === 0) {
    providerReportedTotal = null;
    providerReportedTotalNote = `${missingTotalProviders
      .map((p) => p.label)
      .join(', ')} does not supply a global total count; no total was invented.`;
  } else {
    const partialSum = reportingProviders.reduce(
      (sum, p) => sum + (p.providerReportedTotal ?? 0),
      0
    );
    providerReportedTotal = null;
    providerReportedTotalNote = `Not aggregated across all sources: ${missingTotalProviders
      .map((p) => p.label)
      .join(', ')} does not report a total count (other queried providers reported ${partialSum.toLocaleString()} total openings).`;
  }

  return {
    providerReportedTotal,
    providerReportedTotalNote,
    fetchedCount: params.fetchedCount,
    uniqueCount: params.uniqueCount,
    duplicatesRemoved: params.duplicatesRemoved,
    filteredCount: params.filteredCount,
    returnedCount: params.returnedCount,
    page: params.page,
    pageSize: params.pageSize,
    totalPages: params.totalPages,
  };
}

export interface SearchLiveJobsParams {
  q?: string;
  company?: string;
  location?: string;
  jobType?: JobTypeFilter;
  experienceLevel?: ExperienceLevelFilter;
  skills?: string[];
  provider?: ProviderScopeFilter;
  sort?: JobSortOption;
  page?: number;
  pageSize?: number;
  refresh?: boolean;
}

export async function searchLiveJobs(params: SearchLiveJobsParams): Promise<JobSearchResponse> {
  const q = (params.q || '').trim().slice(0, 120);
  const company = (params.company || '').trim().slice(0, 100);
  const location = (params.location || '').trim().slice(0, 100);
  const jobType: JobTypeFilter = params.jobType || '';
  const experienceLevel: ExperienceLevelFilter = params.experienceLevel || '';
  const skills = (params.skills || [])
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
  const providerScope: ProviderScopeFilter = params.provider || 'all';
  const sort: JobSortOption = params.sort || 'relevance';
  const forceRefresh = Boolean(params.refresh);

  const tasks: Array<Promise<ProviderFetchBatch>> = [];

  // 1. Direct ATS Boards (Greenhouse & Lever)
  if (providerScope === 'all' || providerScope === 'direct_ats') {
    const targetBoards = company
      ? findMatchingCompanyBoards(company)
      : VERIFIED_COMPANY_BOARDS.filter((b) => DEFAULT_BROAD_SEARCH_BOARD_SLUGS.includes(b.slug));

    for (const board of targetBoards) {
      // Include full descriptions when searching specific company or skills/keywords
      const includeContent = Boolean(company || q || skills.length > 0 || providerScope === 'direct_ats');
      if (board.ats === 'greenhouse') {
        tasks.push(fetchGreenhouseBoard(board, includeContent, forceRefresh));
      } else {
        tasks.push(fetchLeverBoard(board, forceRefresh));
      }
    }
  }

  // 2. Remotive Official Public API
  if (providerScope === 'all' || providerScope === 'remotive') {
    tasks.push(fetchRemotiveJobs(q, company, forceRefresh));
  }

  // 3. Arbeitnow Official Public API
  if (providerScope === 'all' || providerScope === 'arbeitnow') {
    tasks.push(fetchArbeitnowJobs(forceRefresh));
  }

  // 4. Adzuna India API (active when credentials configured; reported honestly if not)
  if (providerScope === 'adzuna_in' || (providerScope === 'all' && isAdzunaConfigured())) {
    tasks.push(fetchAdzunaIndiaJobs({ q, company, location, jobType, sort }, forceRefresh));
  }

  const batches = await Promise.all(tasks);
  const providerStatuses = batches.map((b) => b.status);
  const allFetchedJobs = batches.flatMap((b) => b.jobs);

  const { uniqueJobs, duplicatesRemoved } = deduplicateJobs(allFetchedJobs);
  const filteredJobs = filterAndSortJobs(uniqueJobs, {
    q,
    company,
    location,
    jobType,
    experienceLevel,
    skills,
    sort,
  });

  const paged = paginateJobs(filteredJobs, params.page ?? 1, params.pageSize ?? 15);
  const metrics = computeHonestMetrics({
    providerStatuses,
    fetchedCount: allFetchedJobs.length,
    uniqueCount: uniqueJobs.length,
    duplicatesRemoved,
    filteredCount: filteredJobs.length,
    returnedCount: paged.items.length,
    page: paged.page,
    pageSize: paged.pageSize,
    totalPages: paged.totalPages,
  });

  const retrievedAt =
    providerStatuses.find((p) => p.status === 'ok')?.retrievedAt || new Date().toISOString();

  return {
    jobs: paged.items,
    metrics,
    providers: providerStatuses,
    retrievedAt,
    appliedFilters: {
      q,
      company,
      location,
      jobType,
      experienceLevel,
      skills,
      provider: providerScope,
      sort,
    },
  };
}

/**
 * Searches verified direct-ATS companies AND dynamically discovers companies
 * from live public job boards (Remotive, Arbeitnow, Adzuna when configured).
 */
export async function searchLiveCompanies(
  companyQuery: string,
  indiaOrRemoteOnly: boolean,
  forceRefresh: boolean
): Promise<CompaniesSearchResponse> {
  const q = companyQuery.trim().slice(0, 100);
  const qLower = q.toLowerCase();

  const matchingDirectBoards = q
    ? findMatchingCompanyBoards(q)
    : [...VERIFIED_COMPANY_BOARDS];

  const directTasks = matchingDirectBoards.map((board) =>
    board.ats === 'greenhouse'
      ? fetchGreenhouseBoard(board, false, forceRefresh).then((batch) => ({ board, batch }))
      : fetchLeverBoard(board, forceRefresh).then((batch) => ({ board, batch }))
  );

  // Also check live board providers so users can search ANY company beyond the direct ATS list
  const boardTasks: Array<Promise<ProviderFetchBatch>> = [
    fetchRemotiveJobs('', q, forceRefresh),
    fetchArbeitnowJobs(forceRefresh),
  ];
  if (isAdzunaConfigured()) {
    boardTasks.push(
      fetchAdzunaIndiaJobs(
        { q: '', company: q, location: '', jobType: '', sort: 'relevance' },
        forceRefresh
      )
    );
  }

  const [directResults, boardBatches] = await Promise.all([
    Promise.all(directTasks),
    Promise.all(boardTasks),
  ]);

  const providers: ProviderQueryStatus[] = [
    ...directResults.map((r) => r.batch.status),
    ...boardBatches.map((b) => b.status),
  ];

  const companiesByKey = new Map<string, CompanyDirectoryItem>();

  for (const { board, batch } of directResults) {
    const locations = Array.from(
      new Set(
        batch.jobs
          .map((j) => j.location)
          .filter((loc) => loc && loc !== 'Location not specified')
      )
    ).slice(0, 4);

    const indiaRemoteCount = batch.jobs.filter((j) =>
      isIndiaOrRemoteLocation(j.location, j.remote)
    ).length;

    companiesByKey.set(board.slug, {
      slug: board.slug,
      name: board.name,
      sourceType: board.ats,
      sourceName: board.ats === 'greenhouse' ? 'Greenhouse Public API' : 'Lever Public API',
      boardUrl: board.boardUrl,
      openingsCount: batch.status.status === 'ok' ? batch.status.providerReportedTotal : null,
      indiaOrRemoteCount: batch.status.status === 'ok' ? indiaRemoteCount : null,
      sampleLocations: locations,
      retrievedAt: batch.status.retrievedAt,
      status: batch.status.status === 'ok' ? 'ok' : 'error',
      errorMessage: batch.status.errorMessage,
    });
  }

  // Group additional companies returned from Remotive / Arbeitnow / Adzuna
  const { uniqueJobs: boardJobs } = deduplicateJobs(boardBatches.flatMap((b) => b.jobs));
  const grouped = new Map<string, NormalizedJob[]>();
  for (const job of boardJobs) {
    if (qLower && !job.company.toLowerCase().includes(qLower) && !job.companySlug.includes(qLower)) {
      continue;
    }
    if (companiesByKey.has(job.companySlug)) {
      continue; // Direct ATS board already represents this company accurately
    }
    const existing = grouped.get(job.companySlug) || [];
    existing.push(job);
    grouped.set(job.companySlug, existing);
  }

  for (const [slug, jobs] of grouped.entries()) {
    const first = jobs[0];
    const sources = Array.from(new Set(jobs.map((j) => j.sourceName))).join(' + ');
    const locations = Array.from(new Set(jobs.map((j) => j.location))).slice(0, 3);
    const indiaRemoteCount = jobs.filter((j) =>
      isIndiaOrRemoteLocation(j.location, j.remote)
    ).length;

    companiesByKey.set(slug, {
      slug,
      name: first.company,
      sourceType: 'board_aggregated',
      sourceName: sources,
      boardUrl: first.applicationUrl,
      openingsCount: jobs.length,
      indiaOrRemoteCount: indiaRemoteCount,
      sampleLocations: locations,
      retrievedAt: first.retrievedAt,
      status: 'ok',
    });
  }

  let companies = Array.from(companiesByKey.values());
  if (indiaOrRemoteOnly) {
    companies = companies.filter((c) => (c.indiaOrRemoteCount ?? 0) > 0);
  }

  companies.sort((a, b) => {
    // Prioritize verified direct ATS boards with openings, then highest openings
    const aDirect = a.sourceType !== 'board_aggregated' ? 1 : 0;
    const bDirect = b.sourceType !== 'board_aggregated' ? 1 : 0;
    if (bDirect !== aDirect) return bDirect - aDirect;
    return (b.openingsCount ?? -1) - (a.openingsCount ?? -1);
  });

  const retrievedAt =
    providers.find((p) => p.status === 'ok')?.retrievedAt || new Date().toISOString();

  return {
    companies: companies.slice(0, 60),
    totalMatched: companies.length,
    providers,
    retrievedAt,
    query: q,
  };
}

/**
 * Fetches live openings for a specific company (either direct verified ATS board
 * or live company-filtered search across connected job board providers).
 */
export async function fetchCompanyJobs(
  companyIdOrName: string,
  filters: Omit<SearchLiveJobsParams, 'company' | 'provider'>
): Promise<CompanyJobsResponse> {
  const cleanedSlug = companyIdOrName.trim().slice(0, 100);
  const directBoard = findCompanyBoardBySlug(cleanedSlug);
  const forceRefresh = Boolean(filters.refresh);

  if (directBoard) {
    const batch =
      directBoard.ats === 'greenhouse'
        ? await fetchGreenhouseBoard(directBoard, true, forceRefresh)
        : await fetchLeverBoard(directBoard, forceRefresh);

    const { uniqueJobs, duplicatesRemoved } = deduplicateJobs(batch.jobs);
    const filteredJobs = filterAndSortJobs(uniqueJobs, {
      q: filters.q,
      location: filters.location,
      jobType: filters.jobType,
      experienceLevel: filters.experienceLevel,
      skills: filters.skills,
      sort: filters.sort || 'relevance',
    });
    const paged = paginateJobs(filteredJobs, filters.page ?? 1, filters.pageSize ?? 20);
    const metrics = computeHonestMetrics({
      providerStatuses: [batch.status],
      fetchedCount: batch.jobs.length,
      uniqueCount: uniqueJobs.length,
      duplicatesRemoved,
      filteredCount: filteredJobs.length,
      returnedCount: paged.items.length,
      page: paged.page,
      pageSize: paged.pageSize,
      totalPages: paged.totalPages,
    });

    return {
      company: {
        slug: directBoard.slug,
        name: directBoard.name,
        sourceName:
          directBoard.ats === 'greenhouse' ? 'Greenhouse Official Public API' : 'Lever Official Public API',
        boardUrl: directBoard.boardUrl,
        directBoard: true,
      },
      jobs: paged.items,
      metrics,
      providers: [batch.status],
      retrievedAt: batch.status.retrievedAt,
      appliedFilters: {
        q: (filters.q || '').trim(),
        company: directBoard.name,
        location: (filters.location || '').trim(),
        jobType: filters.jobType || '',
        experienceLevel: filters.experienceLevel || '',
        skills: filters.skills || [],
        provider: 'direct_ats',
        sort: filters.sort || 'relevance',
      },
    };
  }

  // Fallback for non-registry companies discovered via Remotive / Arbeitnow / Adzuna
  const displayNameGuess = cleanedSlug.replace(/-/g, ' ');
  const result = await searchLiveJobs({
    ...filters,
    company: displayNameGuess,
    provider: 'all',
  });
  const resolvedName = result.jobs[0]?.company || displayNameGuess;

  return {
    ...result,
    company: {
      slug: slugifyCompanyName(resolvedName),
      name: resolvedName,
      sourceName:
        Array.from(new Set(result.jobs.map((j) => j.sourceName))).join(' + ') ||
        'Connected Job Boards',
      boardUrl: result.jobs[0]?.applicationUrl || '',
      directBoard: false,
    },
  };
}

/**
 * Resolves a single real live job by its deterministic job ID (e.g. greenhouse_razorpay_12345).
 * Checks the short-lived provider cache first, then queries the matching allowlisted live API.
 */
export async function lookupLiveJobById(jobId: string): Promise<NormalizedJob | null> {
  const target = (jobId || '').trim();
  if (!target || target.length > 128) return null;

  // 1. Check in-memory live cache first
  const now = Date.now();
  for (const entry of providerCache.values()) {
    if (now > entry.expiresAt) continue;
    const val = entry.value as { jobs?: NormalizedJob[] } | null;
    if (val && Array.isArray(val.jobs)) {
      const hit = val.jobs.find((j) => j.id === target);
      if (hit) {
        // If it's a Greenhouse lite entry without full content, upgrade to full content
        if (hit.provider === 'greenhouse' && !hit.descriptionText) {
          const board = findCompanyBoardBySlug(hit.companySlug);
          if (board && board.ats === 'greenhouse') {
            const fullBatch = await fetchGreenhouseBoard(board, true, false);
            const fullHit = fullBatch.jobs.find((j) => j.id === target);
            if (fullHit) return fullHit;
          }
        }
        return hit;
      }
    }
  }

  // 2. Direct provider resolution based on deterministic ID prefix
  if (target.startsWith('greenhouse_')) {
    const remainder = target.slice('greenhouse_'.length);
    for (const board of VERIFIED_COMPANY_BOARDS) {
      if (board.ats !== 'greenhouse') continue;
      if (remainder.startsWith(`${board.slug}_`)) {
        const batch = await fetchGreenhouseBoard(board, true, false);
        return batch.jobs.find((j) => j.id === target) || null;
      }
    }
  }

  if (target.startsWith('lever_')) {
    const remainder = target.slice('lever_'.length);
    for (const board of VERIFIED_COMPANY_BOARDS) {
      if (board.ats !== 'lever') continue;
      if (remainder.startsWith(`${board.slug}_`)) {
        const batch = await fetchLeverBoard(board, false);
        return batch.jobs.find((j) => j.id === target) || null;
      }
    }
  }

  if (target.startsWith('remotive_')) {
    const batch = await fetchRemotiveJobs('', '', false);
    const hit = batch.jobs.find((j) => j.id === target);
    if (hit) return hit;
  }

  if (target.startsWith('arbeitnow_')) {
    const batch = await fetchArbeitnowJobs(false);
    const hit = batch.jobs.find((j) => j.id === target);
    if (hit) return hit;
  }

  return null;
}


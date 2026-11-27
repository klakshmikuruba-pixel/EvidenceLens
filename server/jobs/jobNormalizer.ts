import { createHash } from 'node:crypto';
import { isSafeHttpUrl, sanitizeBoundedList } from '../../src/lib/evidenceTypes.ts';
import {
  SAVED_JOB_CONSTRAINTS,
  type ExperienceLevelFilter,
  type JobProviderId,
  type JobSortOption,
  type JobTypeFilter,
  type NormalizedJob,
} from '../../src/lib/jobTypes.ts';

interface SkillPattern {
  canonical: string;
  regex: RegExp;
}

const JOB_SKILL_PATTERNS: SkillPattern[] = [
  { canonical: 'Python', regex: /\bpython\b/i },
  { canonical: 'Java', regex: /\bjava\b(?!\s*script)/i },
  { canonical: 'JavaScript', regex: /\b(?:javascript|es6)\b/i },
  { canonical: 'TypeScript', regex: /\btypescript\b/i },
  { canonical: 'C++', regex: /(?:^|[\s,;/|(])c\+\+(?:$|[\s,;/|).])/i },
  { canonical: 'C#', regex: /(?:^|[\s,;/|(])c#(?:$|[\s,;/|).])/i },
  { canonical: 'Go', regex: /\b(?:golang|go\s+language)\b/i },
  { canonical: 'Rust', regex: /\brust\b/i },
  { canonical: 'Kotlin', regex: /\bkotlin\b/i },
  { canonical: 'Swift', regex: /\bswift\b/i },
  { canonical: 'Ruby', regex: /\bruby\b/i },
  { canonical: 'PHP', regex: /\bphp\b/i },
  { canonical: 'SQL', regex: /\bsql\b/i },
  { canonical: 'PostgreSQL', regex: /\b(?:postgresql|postgres)\b/i },
  { canonical: 'MySQL', regex: /\bmysql\b/i },
  { canonical: 'MongoDB', regex: /\bmongodb\b/i },
  { canonical: 'Redis', regex: /\bredis\b/i },
  { canonical: 'Kafka', regex: /\bkafka\b/i },
  { canonical: 'React', regex: /\breact(?:\.?js)?\b/i },
  { canonical: 'Next.js', regex: /\bnext\.?js\b/i },
  { canonical: 'Angular', regex: /\bangular\b/i },
  { canonical: 'Vue.js', regex: /\bvue(?:\.?js)?\b/i },
  { canonical: 'HTML/CSS', regex: /\b(?:html5?|css3?)\b/i },
  { canonical: 'Tailwind CSS', regex: /\btailwind(?:\s*css)?\b/i },
  { canonical: 'Node.js', regex: /\bnode(?:\.?js)?\b/i },
  { canonical: 'Express.js', regex: /\bexpress(?:\.?js)?\b/i },
  { canonical: 'Spring Boot', regex: /\bspring\s*boot\b/i },
  { canonical: 'Django', regex: /\bdjango\b/i },
  { canonical: 'Flask', regex: /\bflask\b/i },
  { canonical: 'FastAPI', regex: /\bfastapi\b/i },
  { canonical: 'REST APIs', regex: /\brest(?:ful)?\s*apis?\b/i },
  { canonical: 'GraphQL', regex: /\bgraphql\b/i },
  { canonical: 'Microservices', regex: /\bmicroservices?\b/i },
  { canonical: 'Docker', regex: /\bdocker\b/i },
  { canonical: 'Kubernetes', regex: /\b(?:kubernetes|k8s)\b/i },
  { canonical: 'Terraform', regex: /\bterraform\b/i },
  { canonical: 'AWS', regex: /\b(?:aws|amazon\s+web\s+services)\b/i },
  { canonical: 'Google Cloud (GCP)', regex: /\b(?:gcp|google\s+cloud)\b/i },
  { canonical: 'Azure', regex: /\bazure\b/i },
  { canonical: 'Firebase', regex: /\b(?:firebase|firestore)\b/i },
  { canonical: 'Git', regex: /\b(?:git|github|gitlab)\b/i },
  { canonical: 'Linux', regex: /\blinux\b/i },
  { canonical: 'CI/CD', regex: /\b(?:ci\/cd|github\s+actions|jenkins)\b/i },
  { canonical: 'Machine Learning', regex: /\bmachine\s+learning\b/i },
  { canonical: 'Deep Learning', regex: /\bdeep\s+learning\b/i },
  { canonical: 'PyTorch', regex: /\bpytorch\b/i },
  { canonical: 'TensorFlow', regex: /\btensorflow\b/i },
  { canonical: 'Spark', regex: /\b(?:apache\s+spark|pyspark)\b/i },
  { canonical: 'Data Structures & Algorithms', regex: /\b(?:data\s+structures|algorithms|dsa)\b/i },
  { canonical: 'System Design', regex: /\bsystem\s+design\b/i },
  { canonical: 'Distributed Systems', regex: /\bdistributed\s+systems?\b/i },
  { canonical: 'Unit Testing', regex: /\b(?:jest|pytest|junit|vitest|unit\s+test(?:ing|s)?)\b/i },
];

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'ref',
  'source',
  'gh_src',
  'lever-source',
  'fbclid',
  'gclid',
]);

/**
 * Strips raw HTML from external provider job descriptions into clean, safe plain text.
 */
export function stripHtmlToPlainText(rawHtml: string): string {
  if (!rawHtml) return '';
  let text = String(rawHtml);

  // Decode entity-encoded HTML tags returned by some ATS boards (e.g. Greenhouse &lt;p&gt;)
  text = text
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&');

  // Remove script/style blocks entirely
  text = text
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, ' ');

  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function buildDescriptionSnippet(plainText: string, maxLen = 320): string {
  const oneLine = plainText.replace(/\s+/g, ' ').trim();
  if (oneLine.length <= maxLen) return oneLine;
  return `${oneLine.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Produces a deterministic, Firestore-safe document ID (matching ^[a-zA-Z0-9_-]{1,128}$).
 */
export function makeSafeJobDocId(provider: JobProviderId, externalJobId: string): string {
  const cleanedExternal = externalJobId
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const candidate = `${provider}_${cleanedExternal}`;
  if (candidate.length <= 96 && SAVED_JOB_CONSTRAINTS.ID_PATTERN.test(candidate)) {
    return candidate;
  }
  const digest = createHash('sha256')
    .update(`${provider}:${externalJobId}`)
    .digest('hex')
    .slice(0, 24);
  return `${provider}_${digest}`;
}

/**
 * Validates http/https URL and strips tracking parameters for reliable deduplication.
 */
export function canonicalizeJobUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || !isSafeHttpUrl(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    const keepParams: Array<[string, string]> = [];
    parsed.searchParams.forEach((value, key) => {
      if (!TRACKING_PARAMS.has(key.toLowerCase())) {
        keepParams.push([key, value]);
      }
    });
    keepParams.sort(([a], [b]) => a.localeCompare(b));
    const normalizedSearch = new URLSearchParams(keepParams).toString();
    const normalizedPath = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${parsed.protocol}//${parsed.host.toLowerCase()}${normalizedPath}${
      normalizedSearch ? `?${normalizedSearch}` : ''
    }`;
  } catch {
    return '';
  }
}

export function extractJobSkills(
  title: string,
  descriptionText: string,
  providerTags: string[] = []
): string[] {
  const combined = `${title}\n${providerTags.join(', ')}\n${descriptionText}`;
  const found: string[] = [];

  for (const pattern of JOB_SKILL_PATTERNS) {
    if (pattern.regex.test(combined)) {
      found.push(pattern.canonical);
    }
  }

  return sanitizeBoundedList(
    found,
    SAVED_JOB_CONSTRAINTS.REQUIRED_SKILLS_MAX_ITEMS,
    SAVED_JOB_CONSTRAINTS.SKILL_ITEM_MAX
  );
}

export function normalizeJobType(rawType: string, title: string): JobTypeFilter {
  const haystack = `${rawType} ${title}`.toLowerCase();
  if (/\b(?:intern|internship|co-op|trainee)\b/.test(haystack)) return 'internship';
  if (/\b(?:contract|freelance|temporary|temp)\b/.test(haystack)) return 'contract';
  if (/\b(?:part[\s_-]?time)\b/.test(haystack)) return 'part_time';
  if (/\b(?:full[\s_-]?time|permanent|regular)\b/.test(haystack)) return 'full_time';
  return '';
}

export function normalizeExperienceLevel(rawLevel: string, title: string): ExperienceLevelFilter {
  const haystack = `${rawLevel} ${title}`.toLowerCase();
  if (/\b(?:intern|internship|co-op|student|summer\s+analyst)\b/.test(haystack)) {
    return 'internship';
  }
  if (
    /\b(?:entry[\s_-]?level|fresher|new\s+grad|graduate|junior|jr\.?|sde[\s-]?1|sde[\s-]?i\b|swe[\s-]?1|associate\s+engineer|l3\b)\b/.test(
      haystack
    )
  ) {
    return 'entry_level';
  }
  if (
    /\b(?:senior|sr\.?|staff|principal|lead|architect|manager|director|head\s+of|vp\b|sde[\s-]?3|sde[\s-]?iii)\b/.test(
      haystack
    )
  ) {
    return 'senior';
  }
  if (/\b(?:mid[\s_-]?level|sde[\s-]?2|sde[\s-]?ii\b|engineer\s+ii\b|ii\b)\b/.test(haystack)) {
    return 'mid_level';
  }
  return '';
}

function normalizeIdentityText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function richnessScore(job: NormalizedJob): number {
  let score = 0;
  if (job.descriptionText.length > 200) score += 3;
  else if (job.descriptionText.length > 0) score += 1;
  score += Math.min(job.requiredSkills.length, 5);
  if (job.postedAt) score += 2;
  if (job.salaryText) score += 1;
  if (job.provider === 'greenhouse' || job.provider === 'lever') score += 2;
  return score;
}

/**
 * Deduplicates live listings across and within providers using:
 * 1) provider + externalJobId
 * 2) normalized canonical application URL
 * 3) normalized (company + title + primary location) signature
 */
export function deduplicateJobs(jobs: NormalizedJob[]): {
  uniqueJobs: NormalizedJob[];
  duplicatesRemoved: number;
} {
  const byProviderId = new Map<string, number>();
  const byCanonicalUrl = new Map<string, number>();
  const bySignature = new Map<string, number>();
  const uniqueJobs: NormalizedJob[] = [];
  let duplicatesRemoved = 0;

  for (const job of jobs) {
    const providerKey = `${job.provider}::${job.externalJobId.toLowerCase()}`;
    const urlKey = job.canonicalUrl ? job.canonicalUrl.toLowerCase() : '';
    const sigKey = `${normalizeIdentityText(job.company)}::${normalizeIdentityText(
      job.title
    )}::${normalizeIdentityText(job.location.split(',')[0] || '')}`;

    let existingIdx: number | undefined;
    if (byProviderId.has(providerKey)) {
      existingIdx = byProviderId.get(providerKey);
    } else if (urlKey && byCanonicalUrl.has(urlKey)) {
      existingIdx = byCanonicalUrl.get(urlKey);
    } else if (sigKey !== '::::' && bySignature.has(sigKey)) {
      existingIdx = bySignature.get(sigKey);
    }

    if (existingIdx !== undefined) {
      duplicatesRemoved += 1;
      // Keep the richer listing when deduplicating across providers
      if (richnessScore(job) > richnessScore(uniqueJobs[existingIdx])) {
        uniqueJobs[existingIdx] = job;
      }
      continue;
    }

    const idx = uniqueJobs.length;
    uniqueJobs.push(job);
    byProviderId.set(providerKey, idx);
    if (urlKey) byCanonicalUrl.set(urlKey, idx);
    if (sigKey !== '::::') bySignature.set(sigKey, idx);
  }

  return { uniqueJobs, duplicatesRemoved };
}

export interface JobFilterCriteria {
  q?: string;
  company?: string;
  location?: string;
  jobType?: JobTypeFilter;
  experienceLevel?: ExperienceLevelFilter;
  skills?: string[];
  sort?: JobSortOption;
}

function computeRelevanceScore(job: NormalizedJob, queryTokens: string[], skills: string[]): number {
  let score = 0;
  const titleLower = job.title.toLowerCase();
  const companyLower = job.company.toLowerCase();
  const locLower = job.location.toLowerCase();
  const skillsLower = job.requiredSkills.map((s) => s.toLowerCase());

  for (const token of queryTokens) {
    if (titleLower.includes(token)) score += 10;
    else if (skillsLower.some((s) => s.includes(token))) score += 6;
    else if (companyLower.includes(token)) score += 5;
    else if (job.descriptionText.toLowerCase().includes(token)) score += 2;
  }

  for (const sk of skills) {
    if (skillsLower.some((s) => s.includes(sk.toLowerCase()))) {
      score += 8;
    }
  }

  // Slight tie-breaker boost for fresher / India / remote relevance when no explicit sort overrides
  if (/india|bengaluru|bangalore|hyderabad|pune|mumbai|chennai|delhi|noida|gurgaon|gurugram/i.test(locLower)) {
    score += 2;
  }
  if (job.remote) score += 1;

  return score;
}

export function filterAndSortJobs(
  jobs: NormalizedJob[],
  criteria: JobFilterCriteria
): NormalizedJob[] {
  const qTokens = (criteria.q || '')
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const companyNeedle = (criteria.company || '').trim().toLowerCase();
  const locationNeedle = (criteria.location || '').trim().toLowerCase();
  const jobTypeFilter = criteria.jobType || '';
  const expFilter = criteria.experienceLevel || '';
  const skillFilters = (criteria.skills || [])
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const filtered = jobs.filter((job) => {
    if (companyNeedle) {
      const comp = job.company.toLowerCase();
      const slug = job.companySlug.toLowerCase();
      if (!comp.includes(companyNeedle) && !slug.includes(companyNeedle)) {
        return false;
      }
    }

    if (locationNeedle) {
      const loc = job.location.toLowerCase();
      if (locationNeedle === 'remote') {
        if (!job.remote && !loc.includes('remote') && !loc.includes('worldwide') && !loc.includes('anywhere')) {
          return false;
        }
      } else if (locationNeedle === 'india') {
        if (
          !/india|bengaluru|bangalore|hyderabad|pune|mumbai|chennai|delhi|noida|gurgaon|gurugram|kolkata|ahmedabad|indore/i.test(
            loc
          )
        ) {
          return false;
        }
      } else if (locationNeedle === 'bengaluru' || locationNeedle === 'bangalore') {
        if (!/bengaluru|bangalore/i.test(loc)) return false;
      } else if (!loc.includes(locationNeedle)) {
        return false;
      }
    }

    if (jobTypeFilter && job.jobType !== jobTypeFilter) {
      return false;
    }

    if (expFilter && job.experienceLevel !== expFilter) {
      return false;
    }

    if (skillFilters.length > 0) {
      const haystack = `${job.title} ${job.requiredSkills.join(' ')} ${job.descriptionText}`.toLowerCase();
      for (const sk of skillFilters) {
        if (!haystack.includes(sk)) return false;
      }
    }

    if (qTokens.length > 0) {
      const haystack = `${job.title} ${job.company} ${job.location} ${job.requiredSkills.join(' ')} ${job.descriptionText}`.toLowerCase();
      for (const token of qTokens) {
        if (!haystack.includes(token)) return false;
      }
    }

    return true;
  });

  const sortMode: JobSortOption = criteria.sort || 'relevance';

  return [...filtered].sort((a, b) => {
    if (sortMode === 'company_asc') {
      const compCmp = a.company.localeCompare(b.company);
      if (compCmp !== 0) return compCmp;
      return a.title.localeCompare(b.title);
    }

    if (sortMode === 'newest') {
      const timeA = a.postedAt ? Date.parse(a.postedAt) || 0 : 0;
      const timeB = b.postedAt ? Date.parse(b.postedAt) || 0 : 0;
      if (timeB !== timeA) return timeB - timeA;
      return a.title.localeCompare(b.title);
    }

    // relevance
    const scoreA = computeRelevanceScore(a, qTokens, skillFilters);
    const scoreB = computeRelevanceScore(b, qTokens, skillFilters);
    if (scoreB !== scoreA) return scoreB - scoreA;
    const timeA = a.postedAt ? Date.parse(a.postedAt) || 0 : 0;
    const timeB = b.postedAt ? Date.parse(b.postedAt) || 0 : 0;
    return timeB - timeA;
  });
}

export function paginateJobs<T>(
  items: T[],
  requestedPage: number,
  requestedPageSize: number
): {
  items: T[];
  page: number;
  pageSize: number;
  totalPages: number;
} {
  const pageSize = Math.min(Math.max(1, Math.trunc(requestedPageSize) || 15), 50);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(Math.max(1, Math.trunc(requestedPage) || 1), totalPages);
  const start = (page - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page,
    pageSize,
    totalPages,
  };
}

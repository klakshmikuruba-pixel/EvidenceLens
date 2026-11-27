import test from 'node:test';
import assert from 'node:assert/strict';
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
  clearJobProviderCache,
  computeHonestMetrics,
  fetchCompanyJobs,
  getJobProvidersSummary,
  isAdzunaConfigured,
  searchLiveCompanies,
  searchLiveJobs,
} from './jobProviders.ts';
import {
  SAVED_JOB_CONSTRAINTS,
  isListingStale,
  sanitizeSavedJobForStorage,
  type NormalizedJob,
  type ProviderQueryStatus,
} from '../../src/lib/jobTypes.ts';

function makeFixtureJob(overrides: Partial<NormalizedJob> = {}): NormalizedJob {
  return {
    id: 'greenhouse_razorpay_101',
    provider: 'greenhouse',
    sourceName: 'Greenhouse API (Razorpay)',
    externalJobId: 'razorpay:101',
    title: 'Software Engineer I - Backend',
    company: 'Razorpay',
    companySlug: 'razorpay',
    location: 'Bengaluru, Karnataka, India',
    remote: false,
    jobType: 'full_time',
    experienceLevel: 'entry_level',
    requiredSkills: ['Go', 'SQL', 'Kubernetes'],
    descriptionSnippet: 'Build payment services using Go, SQL, and Kubernetes.',
    descriptionText: 'Build payment services using Go, SQL, and Kubernetes in Bengaluru.',
    salaryText: '',
    applicationUrl: 'https://boards.greenhouse.io/razorpay/jobs/101',
    canonicalUrl: 'https://boards.greenhouse.io/razorpay/jobs/101',
    postedAt: '2026-11-20T10:00:00.000Z',
    retrievedAt: '2026-11-26T00:00:00.000Z',
    ...overrides,
  };
}

// =========================================================================
// 1. Offline Deterministic Unit Tests (HTML sanitization, URLs, skills, dedupe)
// =========================================================================

test('stripHtmlToPlainText removes script/style blocks and decodes entity-encoded HTML tags', () => {
  const raw =
    '&lt;p&gt;We use &lt;strong&gt;React&lt;/strong&gt; &amp; TypeScript.&lt;/p&gt;<script>alert("xss")</script><style>body{color:red}</style><ul><li>PostgreSQL</li><li>Docker</li></ul>';
  const cleaned = stripHtmlToPlainText(raw);
  assert.ok(cleaned.includes('We use React & TypeScript.'));
  assert.ok(cleaned.includes('PostgreSQL'));
  assert.ok(cleaned.includes('Docker'));
  assert.equal(cleaned.includes('<script>'), false);
  assert.equal(cleaned.includes('alert("xss")'), false);
  assert.equal(cleaned.includes('color:red'), false);
  assert.equal(cleaned.includes('<p>'), false);
});

test('canonicalizeJobUrl strips tracking params and rejects unsafe schemes', () => {
  const cleaned = canonicalizeJobUrl(
    'https://Boards.Greenhouse.IO/stripe/jobs/42/?utm_source=linkedin&gh_src=abc&team=core&utm_medium=social'
  );
  assert.equal(cleaned, 'https://boards.greenhouse.io/stripe/jobs/42?team=core');

  assert.equal(canonicalizeJobUrl('javascript:alert(1)'), '');
  assert.equal(canonicalizeJobUrl('data:text/html,<script>1</script>'), '');
  assert.equal(canonicalizeJobUrl('ftp://example.com/job/1'), '');
  assert.equal(canonicalizeJobUrl(''), '');
});

test('extractJobSkills, normalizeJobType, normalizeExperienceLevel, and buildDescriptionSnippet work accurately', () => {
  const skills = extractJobSkills(
    'Backend Software Engineer Intern',
    'Experience with Python, FastAPI, PostgreSQL, Docker, AWS, and Git.',
    ['REST APIs']
  );
  assert.ok(skills.includes('Python'));
  assert.ok(skills.includes('FastAPI'));
  assert.ok(skills.includes('PostgreSQL'));
  assert.ok(skills.includes('Docker'));
  assert.ok(skills.includes('AWS'));
  assert.ok(skills.includes('Git'));
  assert.ok(skills.includes('REST APIs'));
  assert.equal(skills.includes('Java'), false);

  assert.equal(normalizeJobType('', 'Summer Software Intern'), 'internship');
  assert.equal(normalizeJobType('Full-Time', 'Software Engineer'), 'full_time');
  assert.equal(normalizeJobType('Contract', 'Frontend Developer'), 'contract');
  assert.equal(normalizeJobType('Part-time', 'QA Analyst'), 'part_time');

  assert.equal(normalizeExperienceLevel('', 'SDE 1 - Payments'), 'entry_level');
  assert.equal(normalizeExperienceLevel('', 'Engineering Intern'), 'internship');
  assert.equal(normalizeExperienceLevel('', 'SDE II - Core'), 'mid_level');
  assert.equal(normalizeExperienceLevel('', 'Senior Staff Engineer'), 'senior');

  const snippet = buildDescriptionSnippet('a'.repeat(400), 100);
  assert.equal(snippet.length, 100);
  assert.ok(snippet.endsWith('…'));
});

test('makeSafeJobDocId always matches hardened Firestore document ID regex', () => {
  const simple = makeSafeJobDocId('greenhouse', 'razorpay_12345');
  assert.match(simple, SAVED_JOB_CONSTRAINTS.ID_PATTERN);

  const complex = makeSafeJobDocId(
    'arbeitnow',
    'very/long/slug/with spaces & unicode 🚀 ' + 'x'.repeat(200)
  );
  assert.match(complex, SAVED_JOB_CONSTRAINTS.ID_PATTERN);
  assert.ok(complex.length <= 128);
});

test('deduplicateJobs removes duplicates by provider ID, canonical URL, and normalized signature while keeping richer listing', () => {
  const base = makeFixtureJob({
    id: 'remotive_9001',
    provider: 'remotive',
    sourceName: 'Remotive',
    externalJobId: '9001',
    title: 'Frontend Engineer',
    company: 'Stripe',
    companySlug: 'stripe',
    location: 'Bengaluru, India',
    descriptionText: 'Short summary',
    requiredSkills: ['React'],
    applicationUrl: 'https://boards.greenhouse.io/stripe/jobs/555',
    canonicalUrl: 'https://boards.greenhouse.io/stripe/jobs/555',
  });

  // Duplicate 1: exact same provider + externalJobId
  const dupProviderId = makeFixtureJob({
    ...base,
    canonicalUrl: 'https://remotive.com/remote-jobs/9001',
  });

  // Duplicate 2: different provider, same canonical URL, richer direct-ATS listing -> should replace base
  const richerSameUrl = makeFixtureJob({
    id: 'greenhouse_stripe_555',
    provider: 'greenhouse',
    sourceName: 'Greenhouse API (Stripe)',
    externalJobId: 'stripe:555',
    title: 'Frontend Engineer',
    company: 'Stripe',
    companySlug: 'stripe',
    location: 'Bengaluru, India',
    descriptionText: 'Detailed description '.repeat(20),
    requiredSkills: ['React', 'TypeScript', 'HTML/CSS', 'REST APIs'],
    applicationUrl: 'https://boards.greenhouse.io/stripe/jobs/555',
    canonicalUrl: 'https://boards.greenhouse.io/stripe/jobs/555',
  });

  // Duplicate 3: different URL and provider, same normalized company + title + primary location
  const dupSignature = makeFixtureJob({
    id: 'arbeitnow_stripe_fe',
    provider: 'arbeitnow',
    sourceName: 'Arbeitnow',
    externalJobId: 'stripe-fe',
    title: 'Frontend Engineer!',
    company: 'Stripe',
    companySlug: 'stripe',
    location: 'Bengaluru, Karnataka',
    descriptionText: 'Short copy',
    requiredSkills: ['React'],
    applicationUrl: 'https://www.arbeitnow.com/view/stripe-fe',
    canonicalUrl: 'https://www.arbeitnow.com/view/stripe-fe',
  });

  // Distinct job
  const distinct = makeFixtureJob({
    id: 'lever_meesho_777',
    provider: 'lever',
    sourceName: 'Lever API (Meesho)',
    externalJobId: 'meesho:777',
    title: 'Backend Engineer',
    company: 'Meesho',
    companySlug: 'meesho',
    location: 'Bengaluru, India',
    applicationUrl: 'https://jobs.lever.co/meesho/777',
    canonicalUrl: 'https://jobs.lever.co/meesho/777',
  });

  const { uniqueJobs, duplicatesRemoved } = deduplicateJobs([
    base,
    dupProviderId,
    richerSameUrl,
    dupSignature,
    distinct,
  ]);

  assert.equal(uniqueJobs.length, 2);
  assert.equal(duplicatesRemoved, 3);
  // Richer direct Greenhouse listing won over Remotive
  assert.equal(uniqueJobs[0].provider, 'greenhouse');
  assert.equal(uniqueJobs[0].id, 'greenhouse_stripe_555');
  assert.equal(uniqueJobs[1].company, 'Meesho');
});

test('filterAndSortJobs and paginateJobs enforce filters, sorting, and page bounds', () => {
  const jobs: NormalizedJob[] = [
    makeFixtureJob({
      id: 'j1',
      title: 'Backend Software Engineer',
      company: 'Razorpay',
      companySlug: 'razorpay',
      location: 'Bengaluru, India',
      jobType: 'full_time',
      experienceLevel: 'entry_level',
      requiredSkills: ['Go', 'PostgreSQL', 'Docker'],
      postedAt: '2026-11-22T00:00:00.000Z',
    }),
    makeFixtureJob({
      id: 'j2',
      title: 'Frontend Intern',
      company: 'Acme Labs',
      companySlug: 'acme-labs',
      location: 'Worldwide Remote',
      remote: true,
      jobType: 'internship',
      experienceLevel: 'internship',
      requiredSkills: ['React', 'TypeScript'],
      postedAt: '2026-11-25T00:00:00.000Z',
    }),
    makeFixtureJob({
      id: 'j3',
      title: 'Backend Engineer',
      company: 'Beta Cloud',
      companySlug: 'beta-cloud',
      location: 'Berlin, Germany',
      remote: false,
      jobType: 'full_time',
      experienceLevel: 'senior',
      requiredSkills: ['Go', 'Docker'],
      postedAt: '2026-11-24T00:00:00.000Z',
    }),
  ];

  // India location filter matches Bengaluru
  const indiaOnly = filterAndSortJobs(jobs, { location: 'India' });
  assert.deepEqual(
    indiaOnly.map((j) => j.id),
    ['j1']
  );

  // Remote filter matches j2
  const remoteOnly = filterAndSortJobs(jobs, { location: 'remote', jobType: 'internship' });
  assert.deepEqual(
    remoteOnly.map((j) => j.id),
    ['j2']
  );

  // Skills AND filter
  const goAndDocker = filterAndSortJobs(jobs, { skills: ['Go', 'Docker'], sort: 'newest' });
  assert.deepEqual(
    goAndDocker.map((j) => j.id),
    ['j3', 'j1']
  );

  // Company alphabetical sort
  const byCompany = filterAndSortJobs(jobs, { sort: 'company_asc' });
  assert.deepEqual(
    byCompany.map((j) => j.company),
    ['Acme Labs', 'Beta Cloud', 'Razorpay']
  );

  // Pagination bounds
  const page2 = paginateJobs(byCompany, 2, 2);
  assert.equal(page2.page, 2);
  assert.equal(page2.totalPages, 2);
  assert.equal(page2.items.length, 1);
  assert.equal(page2.items[0].company, 'Razorpay');

  // Out-of-bounds page clamps cleanly
  const clamped = paginateJobs(byCompany, 99, 2);
  assert.equal(clamped.page, 2);
});

test('computeHonestMetrics never invents a total when any queried provider omits providerReportedTotal', () => {
  const ghOk: ProviderQueryStatus = {
    provider: 'greenhouse',
    label: 'Greenhouse (Razorpay)',
    status: 'ok',
    providerReportedTotal: 120,
    fetchedCount: 120,
    retrievedAt: '2026-11-26T00:00:00.000Z',
    cached: false,
    supportedFilters: ['role'],
  };
  const remotiveOk: ProviderQueryStatus = {
    provider: 'remotive',
    label: 'Remotive',
    status: 'ok',
    providerReportedTotal: 45,
    fetchedCount: 45,
    retrievedAt: '2026-11-26T00:00:00.000Z',
    cached: false,
    supportedFilters: ['role'],
  };
  const arbeitnowOk: ProviderQueryStatus = {
    provider: 'arbeitnow',
    label: 'Arbeitnow',
    status: 'ok',
    providerReportedTotal: null,
    fetchedCount: 100,
    retrievedAt: '2026-11-26T00:00:00.000Z',
    cached: false,
    supportedFilters: ['role'],
  };

  // All providers supply totals -> exact sum
  const exact = computeHonestMetrics({
    providerStatuses: [ghOk, remotiveOk],
    fetchedCount: 165,
    uniqueCount: 160,
    duplicatesRemoved: 5,
    filteredCount: 40,
    returnedCount: 15,
    page: 1,
    pageSize: 15,
    totalPages: 3,
  });
  assert.equal(exact.providerReportedTotal, 165);
  assert.equal(exact.fetchedCount, 165);
  assert.equal(exact.uniqueCount, 160);
  assert.equal(exact.duplicatesRemoved, 5);
  assert.equal(exact.filteredCount, 40);
  assert.equal(exact.returnedCount, 15);

  // Mixed with Arbeitnow (null total) -> MUST be null, never invented
  const mixed = computeHonestMetrics({
    providerStatuses: [ghOk, arbeitnowOk],
    fetchedCount: 220,
    uniqueCount: 218,
    duplicatesRemoved: 2,
    filteredCount: 50,
    returnedCount: 15,
    page: 1,
    pageSize: 15,
    totalPages: 4,
  });
  assert.equal(mixed.providerReportedTotal, null);
  assert.match(mixed.providerReportedTotalNote, /Arbeitnow/i);
  assert.match(mixed.providerReportedTotalNote, /120/);

  // Arbeitnow alone -> null with explicit "no total was invented" explanation
  const onlyArbeitnow = computeHonestMetrics({
    providerStatuses: [arbeitnowOk],
    fetchedCount: 100,
    uniqueCount: 100,
    duplicatesRemoved: 0,
    filteredCount: 20,
    returnedCount: 15,
    page: 1,
    pageSize: 15,
    totalPages: 2,
  });
  assert.equal(onlyArbeitnow.providerReportedTotal, null);
  assert.match(onlyArbeitnow.providerReportedTotalNote, /no total was invented/i);
});

test('sanitizeSavedJobForStorage enforces Firestore schema limits and blocks unsafe URLs', () => {
  const validJob = makeFixtureJob({
    applicationUrl: 'javascript:alert(1)',
    requiredSkills: Array.from({ length: 40 }, (_, i) => `Skill_${i}`),
    descriptionSnippet: 'x'.repeat(2000),
  });

  const result = sanitizeSavedJobForStorage('user_abc_123', validJob);
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.match(result.docId, SAVED_JOB_CONSTRAINTS.ID_PATTERN);
    assert.equal(result.data.uid, 'user_abc_123');
    assert.equal(result.data.applicationUrl, ''); // unsafe URL stripped
    assert.equal(result.data.requiredSkills.length, SAVED_JOB_CONSTRAINTS.REQUIRED_SKILLS_MAX_ITEMS);
    assert.equal(result.data.descriptionSnippet.length, SAVED_JOB_CONSTRAINTS.DESCRIPTION_SNIPPET_MAX);
  }

  const invalid = sanitizeSavedJobForStorage('user_abc_123', makeFixtureJob({ title: '   ' }));
  assert.equal(invalid.valid, false);
});

test('isListingStale detects snapshots older than 24 hours honestly', () => {
  const freshIso = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const staleIso = new Date(Date.now() - 30 * 60 * 60 * 1000).toISOString();
  assert.equal(isListingStale(freshIso, 24), false);
  assert.equal(isListingStale(staleIso, 24), true);
  assert.equal(isListingStale('invalid-date', 24), true);
});

test('getJobProvidersSummary reports live configured providers and optional Adzuna setup honestly', () => {
  const summary = getJobProvidersSummary();
  assert.equal(summary.directAtsCompanyCount >= 15, true);
  const arbeitnow = summary.activeProviders.find((p) => p.id === 'arbeitnow');
  assert.equal(arbeitnow?.suppliesTotalCount, false);
  const adzuna = summary.activeProviders.find((p) => p.id === 'adzuna_in');
  assert.equal(adzuna?.configured, isAdzunaConfigured());
  if (!isAdzunaConfigured()) {
    assert.match(adzuna?.setupNote || '', /ADZUNA_APP_ID/);
  }
});

// =========================================================================
// 2. Live Permitted-Provider Integration Tests (Real HTTP APIs, No Mocks)
// =========================================================================

test('LIVE: Direct ATS Greenhouse search (Razorpay) returns genuine listings and exact provider-reported total', async () => {
  clearJobProviderCache();
  const res = await searchLiveJobs({
    provider: 'direct_ats',
    company: 'razorpay',
    page: 1,
    pageSize: 5,
    refresh: true,
  });

  assert.equal(res.providers.length >= 1, true);
  const ghStatus = res.providers.find((p) => p.provider === 'greenhouse');
  assert.ok(ghStatus, 'Expected Greenhouse Razorpay status');
  assert.equal(ghStatus.status, 'ok');
  assert.equal(typeof res.metrics.providerReportedTotal, 'number');
  assert.ok((res.metrics.providerReportedTotal ?? 0) > 0, 'Razorpay should have live openings');
  assert.ok(res.jobs.length > 0 && res.jobs.length <= 5);
  assert.ok(!Number.isNaN(Date.parse(res.retrievedAt)));

  for (const job of res.jobs) {
    assert.equal(job.company, 'Razorpay');
    assert.equal(job.provider, 'greenhouse');
    assert.ok(job.title.length > 2);
    assert.ok(job.applicationUrl.startsWith('https://'));
    assert.equal(job.descriptionText.includes('<script>'), false);
  }
});

test('LIVE: Arbeitnow provider returns genuine listings with providerReportedTotal strictly null', async () => {
  const res = await searchLiveJobs({
    provider: 'arbeitnow',
    page: 1,
    pageSize: 5,
    refresh: true,
  });

  const status = res.providers.find((p) => p.provider === 'arbeitnow');
  assert.ok(status);
  assert.equal(status.status, 'ok');
  assert.equal(status.providerReportedTotal, null);
  assert.equal(res.metrics.providerReportedTotal, null);
  assert.ok(res.metrics.fetchedCount > 0);
  assert.ok(res.jobs.length > 0 && res.jobs.length <= 5);
  assert.ok(res.jobs[0].applicationUrl.startsWith('https://'));
});

test('LIVE: Remotive provider returns genuine remote software listings with real total count', async () => {
  const res = await searchLiveJobs({
    provider: 'remotive',
    q: 'developer',
    page: 1,
    pageSize: 5,
    refresh: true,
  });

  const status = res.providers.find((p) => p.provider === 'remotive');
  assert.ok(status);
  assert.equal(status.status, 'ok');
  assert.equal(typeof status.providerReportedTotal, 'number');
  assert.ok((status.providerReportedTotal ?? 0) > 0);
  assert.ok(res.jobs.length > 0);
  assert.equal(res.jobs[0].sourceName, 'Remotive');
  assert.equal(res.jobs[0].remote, true);
});

test('LIVE: Company search and company job listing page work end-to-end for Lever board (Meesho)', async () => {
  const companySearch = await searchLiveCompanies('meesho', false, true);
  assert.ok(companySearch.companies.length >= 1);
  const meesho = companySearch.companies.find((c) => c.slug === 'meesho');
  assert.ok(meesho, 'Expected Meesho in live company search');
  assert.equal(meesho.sourceType, 'lever');
  assert.equal(meesho.status, 'ok');
  assert.ok((meesho.openingsCount ?? 0) > 0);

  const companyJobs = await fetchCompanyJobs('meesho', { page: 1, pageSize: 5, refresh: false });
  assert.equal(companyJobs.company.name, 'Meesho');
  assert.equal(companyJobs.company.directBoard, true);
  assert.ok(companyJobs.jobs.length > 0);
  assert.ok(companyJobs.jobs[0].applicationUrl.startsWith('https://'));
  assert.equal(typeof companyJobs.metrics.providerReportedTotal, 'number');

  // Broad company directory search exercises both direct ATS boards and Remotive/Arbeitnow aggregation
  const directory = await searchLiveCompanies('', false, false);
  assert.ok(directory.companies.length >= 10);
  assert.ok(directory.companies.some((c) => c.sourceType === 'board_aggregated'));
});

test('LIVE: Unconfigured Adzuna India provider reports honest not_configured status with zero fabricated jobs', async () => {
  if (isAdzunaConfigured()) {
    return;
  }
  const res = await searchLiveJobs({
    provider: 'adzuna_in',
    q: 'software engineer',
    location: 'Bengaluru',
  });
  assert.equal(res.jobs.length, 0);
  assert.equal(res.metrics.providerReportedTotal, null);
  assert.equal(res.metrics.fetchedCount, 0);
  assert.equal(res.providers.length, 1);
  assert.equal(res.providers[0].status, 'not_configured');
  assert.match(res.providers[0].errorMessage || '', /ADZUNA_APP_ID/);
});

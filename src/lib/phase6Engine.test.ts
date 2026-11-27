import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APPLICATION_STATUS_LIST,
  isValidIsoDateString,
  normalizeApplicationStatus,
  sanitizeApplicationInput,
  sanitizePrivacyPreferencesInput,
  type StoredActivityEvent,
  type StoredJobApplication,
} from './phase6Types.ts';
import {
  buildRecentActivityFeed,
  computeDashboardMetrics,
  computeRecommendedNextAction,
  filterAndSortApplications,
  findApplicationsForSavedJob,
  findDuplicateApplications,
} from './phase6Engine.ts';
import type { UserProfileRecord } from './authPolicy.ts';
import type { StoredEvidenceItem, StoredResumeRecord } from './evidenceTypes.ts';
import type { StoredSavedJob } from './jobTypes.ts';
import type { StoredCareerRoadmap } from './phase5Types.ts';

function makeApp(overrides: Partial<StoredJobApplication> = {}): StoredJobApplication {
  return {
    id: 'app_1',
    uid: 'user_abc',
    externalJobId: 'greenhouse_razorpay_101',
    company: 'Razorpay',
    role: 'Backend Engineer Intern',
    applicationUrl: 'https://boards.greenhouse.io/razorpay/jobs/101',
    status: 'applied',
    notes: 'Applied with updated Node.js project portfolio.',
    nextFollowUpDate: '2026-12-05',
    appliedAt: '2026-11-20',
    createdAt: { seconds: 1700000000 },
    updatedAt: { seconds: 1700005000 },
    ...overrides,
  };
}

test('Phase 6 supports all 7 required application statuses and sanitizes valid inputs', () => {
  assert.deepEqual([...APPLICATION_STATUS_LIST], [
    'interested',
    'applied',
    'assessment',
    'interview',
    'offer',
    'rejected',
    'withdrawn',
  ]);

  for (const status of APPLICATION_STATUS_LIST) {
    const result = sanitizeApplicationInput({
      role: '  Software Engineer Intern  ',
      company: '  Postman ',
      applicationUrl: 'https://careers.postman.com/jobs/123',
      externalJobId: 'greenhouse_postman_123',
      status,
      appliedAt: '2026-11-26',
      nextFollowUpDate: '2026-12-02',
      notes: 'Submitted via official careers portal.',
    });
    assert.equal(result.valid, true);
    if (result.valid) {
      assert.equal(result.data.role, 'Software Engineer Intern');
      assert.equal(result.data.company, 'Postman');
      assert.equal(result.data.status, status);
    }
  }
});

test('Phase 6 validation blocks empty required fields, unsafe URLs, invalid dates, and oversized notes', () => {
  const missingFields = sanitizeApplicationInput({
    role: '   ',
    company: '',
    status: 'applied',
  });
  assert.equal(missingFields.valid, false);

  const unsafeUrl = sanitizeApplicationInput({
    role: 'SDE Intern',
    company: 'Acme',
    applicationUrl: 'javascript:alert(1)',
    status: 'applied',
  });
  assert.equal(unsafeUrl.valid, false);
  if (!unsafeUrl.valid) {
    assert.ok(unsafeUrl.fieldErrors.applicationUrl);
  }

  const badDate = sanitizeApplicationInput({
    role: 'SDE Intern',
    company: 'Acme',
    status: 'applied',
    appliedAt: '2026-02-30',
  });
  assert.equal(badDate.valid, false);
  assert.equal(isValidIsoDateString('2026-02-28'), true);
  assert.equal(isValidIsoDateString('2026-02-30'), false);

  const longNotes = sanitizeApplicationInput({
    role: 'SDE Intern',
    company: 'Acme',
    status: 'applied',
    notes: 'x'.repeat(2005),
  });
  assert.equal(longNotes.valid, false);

  assert.equal(normalizeApplicationStatus('saved'), 'interested');
});

test('Duplicate detection catches matching job ID, URL, and company+role while excluding self during edit', () => {
  const existing = [
    makeApp({
      id: 'app_1',
      externalJobId: 'greenhouse_razorpay_101',
      company: 'Razorpay',
      role: 'Backend Engineer Intern',
      applicationUrl: 'https://boards.greenhouse.io/razorpay/jobs/101',
    }),
  ];

  const byJobId = findDuplicateApplications(existing, {
    externalJobId: 'greenhouse_razorpay_101',
    company: 'Different Name',
    role: 'Different Title',
  });
  assert.equal(byJobId.length, 1);
  assert.equal(byJobId[0].reason, 'same_job_id');

  const byUrl = findDuplicateApplications(existing, {
    company: 'Razorpay India',
    role: 'Backend Intern',
    applicationUrl: 'https://boards.greenhouse.io/razorpay/jobs/101/',
  });
  assert.equal(byUrl.length, 1);
  assert.equal(byUrl[0].reason, 'same_url');

  const byCompanyRole = findDuplicateApplications(existing, {
    company: '  razorpay ',
    role: 'backend   engineer intern',
  });
  assert.equal(byCompanyRole.length, 1);
  assert.equal(byCompanyRole[0].reason, 'same_company_and_role');

  const editingSelf = findDuplicateApplications(
    existing,
    {
      externalJobId: 'greenhouse_razorpay_101',
      company: 'Razorpay',
      role: 'Backend Engineer Intern',
    },
    'app_1'
  );
  assert.equal(editingSelf.length, 0);
});

test('Application filtering, search, and sorting work accurately', () => {
  const apps = [
    makeApp({
      id: 'a1',
      company: 'Razorpay',
      role: 'Backend Intern',
      status: 'interview',
      appliedAt: '2026-11-15',
      updatedAt: { seconds: 1700001000 },
    }),
    makeApp({
      id: 'a2',
      company: 'Zerodha',
      role: 'Frontend Developer',
      status: 'applied',
      appliedAt: '2026-11-22',
      updatedAt: { seconds: 1700009000 },
    }),
    makeApp({
      id: 'a3',
      company: 'Postman',
      role: 'API Engineer',
      status: 'rejected',
      appliedAt: '2026-11-10',
      updatedAt: { seconds: 1700003000 },
    }),
  ];

  const byStatus = filterAndSortApplications(apps, {
    statusFilter: 'interview',
    searchQuery: '',
    sortBy: 'updated_desc',
  });
  assert.deepEqual(
    byStatus.map((a) => a.id),
    ['a1']
  );

  const bySearch = filterAndSortApplications(apps, {
    statusFilter: 'all',
    searchQuery: 'zero',
    sortBy: 'updated_desc',
  });
  assert.deepEqual(
    bySearch.map((a) => a.id),
    ['a2']
  );

  const byAppliedAsc = filterAndSortApplications(apps, {
    statusFilter: 'all',
    searchQuery: '',
    sortBy: 'applied_asc',
  });
  assert.deepEqual(
    byAppliedAsc.map((a) => a.id),
    ['a3', 'a1', 'a2']
  );

  const byUpdatedDesc = filterAndSortApplications(apps, {
    statusFilter: 'all',
    searchQuery: '',
    sortBy: 'updated_desc',
  });
  assert.deepEqual(
    byUpdatedDesc.map((a) => a.id),
    ['a2', 'a3', 'a1']
  );
});

test('Saved Jobs integration accurately links saved jobs to tracked applications', () => {
  const savedJob: StoredSavedJob = {
    id: 'greenhouse_razorpay_101',
    uid: 'user_abc',
    provider: 'greenhouse',
    sourceName: 'Greenhouse · Razorpay',
    externalJobId: '101',
    title: 'Backend Engineer Intern',
    company: 'Razorpay',
    location: 'Bengaluru, India',
    jobType: 'internship',
    experienceLevel: 'internship',
    requiredSkills: ['Node.js', 'PostgreSQL'],
    descriptionSnippet: 'Build backend payment APIs.',
    applicationUrl: 'https://boards.greenhouse.io/razorpay/jobs/101',
    retrievedAt: '2026-11-26T10:00:00Z',
  };

  const apps = [
    makeApp({ id: 'app_linked', externalJobId: 'greenhouse_razorpay_101' }),
    makeApp({
      id: 'app_other',
      externalJobId: 'lever_cred_99',
      company: 'CRED',
      role: 'iOS Intern',
      applicationUrl: 'https://jobs.lever.co/cred/99',
    }),
  ];

  const linked = findApplicationsForSavedJob(savedJob, apps);
  assert.deepEqual(
    linked.map((a) => a.id),
    ['app_linked']
  );
});

test('Dashboard metrics and empty states compute exact zero-fabrication counts', () => {
  const emptyMetrics = computeDashboardMetrics({
    evidenceItems: [],
    savedJobs: [],
    roadmaps: [],
    applications: [],
  });
  assert.equal(emptyMetrics.totalSavedJobs, 0);
  assert.equal(emptyMetrics.activeRoadmapTasks, 0);
  assert.equal(emptyMetrics.completedRoadmapTasks, 0);
  assert.equal(emptyMetrics.applicationsInProgress, 0);
  assert.equal(emptyMetrics.totalApplications, 0);

  const emptyFeed = buildRecentActivityFeed({
    resumes: [],
    evidenceItems: [],
    savedJobs: [],
    roadmaps: [],
    applications: [],
    activityEvents: [],
  });
  assert.equal(emptyFeed.length, 0);

  const emptyProfile: UserProfileRecord = {
    uid: 'user_abc',
    displayName: 'Aarav',
    email: 'aarav@example.com',
    emailVerified: true,
    targetRole: '',
    experienceLevel: '',
    preferredLocations: [],
    preferredJobTypes: [],
    remotePreference: '',
    onboardingCompleted: false,
  };
  const nextForEmpty = computeRecommendedNextAction({
    profile: emptyProfile,
    resumes: [],
    evidenceItems: [],
    savedJobs: [],
    roadmaps: [],
    applications: [],
  });
  assert.equal(nextForEmpty.to, '/onboarding');
});

test('Dashboard metrics, activity feed, and recommended next action reflect real user records', () => {
  const resumes: StoredResumeRecord[] = [
    {
      id: 'res_1',
      uid: 'user_abc',
      fileName: 'aarav_resume.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 50000,
      extractedSkills: ['Node.js', 'SQL'],
      sectionSummary: 'Skills detected: 2',
      education: ['B.Tech CSE'],
      projects: ['API Gateway'],
      internships: [],
      experience: [],
      certifications: [],
      achievements: [],
      extractedTextPreview: '',
      retentionMode: 'structured_only',
      extractionMethod: 'deterministic',
      redactionCount: 2,
      createdAt: { seconds: 1700001000 },
    },
  ];
  const evidenceItems: StoredEvidenceItem[] = [
    {
      id: 'ev_1',
      uid: 'user_abc',
      skill: 'Node.js',
      sourceSection: 'projects',
      evidenceType: 'project',
      projectName: 'Payment Webhook Engine',
      description: 'Built Express API with Jest tests',
      evidenceUrl: 'https://github.com/example/webhook',
      evidenceText: 'Built Express API with Jest tests',
      assessmentState: 'SUPPORTED',
      assessmentExplanation: 'Concrete project evidence.',
      confirmationStatus: 'confirmed',
      resumeId: 'res_1',
      createdAt: { seconds: 1700001500 },
      updatedAt: { seconds: 1700001600 },
    },
  ];
  const savedJobs: StoredSavedJob[] = [
    {
      id: 'greenhouse_razorpay_101',
      uid: 'user_abc',
      provider: 'greenhouse',
      sourceName: 'Greenhouse · Razorpay',
      externalJobId: '101',
      title: 'Backend Engineer Intern',
      company: 'Razorpay',
      location: 'Bengaluru',
      jobType: 'internship',
      experienceLevel: 'internship',
      requiredSkills: ['Node.js', 'Docker'],
      descriptionSnippet: 'Backend team',
      applicationUrl: 'https://boards.greenhouse.io/razorpay/jobs/101',
      retrievedAt: '2026-11-26T10:00:00Z',
      savedAt: { seconds: 1700002000 },
    },
  ];
  const roadmaps: StoredCareerRoadmap[] = [
    {
      id: 'rm_1',
      uid: 'user_abc',
      targetRole: 'Backend Engineer Intern — Razorpay',
      targetJobIds: ['greenhouse_razorpay_101'],
      tasks: [
        {
          id: 't1',
          skill: 'Docker',
          gapState: 'ABSENT',
          title: 'Containerize API with Docker',
          description: 'Package Node API in a multi-stage Dockerfile.',
          deliverable: 'Dockerfile + compose',
          acceptanceCriteria: ['Runs cleanly with healthcheck'],
          estimatedHours: 4,
          jobId: 'greenhouse_razorpay_101',
          jobTitle: 'Backend Engineer Intern',
          company: 'Razorpay',
          status: 'in_progress',
          completedAt: '',
          linkedEvidenceId: '',
          evidenceUrl: '',
        },
        {
          id: 't2',
          skill: 'Node.js',
          gapState: 'CLAIMED_BUT_WEAK',
          title: 'Add integration tests',
          description: 'Write Supertest integration tests for webhook routes.',
          deliverable: 'Passing test suite',
          acceptanceCriteria: ['CI green'],
          estimatedHours: 3,
          jobId: 'greenhouse_razorpay_101',
          jobTitle: 'Backend Engineer Intern',
          company: 'Razorpay',
          status: 'completed',
          completedAt: '2026-11-25T10:00:00Z',
          linkedEvidenceId: 'ev_1',
          evidenceUrl: '',
        },
      ],
      completedTaskCount: 1,
      totalTaskCount: 2,
      createdAt: { seconds: 1700003000 },
      updatedAt: { seconds: 1700004000 },
    },
  ];
  const applications: StoredJobApplication[] = [
    makeApp({ id: 'app_active', status: 'interview', nextFollowUpDate: '2026-12-01' }),
    makeApp({ id: 'app_offer', status: 'offer', nextFollowUpDate: '' }),
    makeApp({ id: 'app_rejected', status: 'rejected', nextFollowUpDate: '2026-11-30' }),
  ];
  const activityEvents: StoredActivityEvent[] = [
    {
      id: 'act_1',
      uid: 'user_abc',
      action: 'Updated job application',
      relatedEntity: 'Backend Engineer Intern at Razorpay (interview)',
      timestamp: { seconds: 1700008000 },
    },
  ];

  const metrics = computeDashboardMetrics({
    evidenceItems,
    savedJobs,
    roadmaps,
    applications,
  });

  assert.equal(metrics.totalSavedJobs, 1);
  assert.equal(metrics.activeRoadmapTasks, 1);
  assert.equal(metrics.completedRoadmapTasks, 1);
  assert.equal(metrics.totalRoadmapTasks, 2);
  assert.equal(metrics.applicationsInProgress, 1);
  assert.equal(metrics.totalApplications, 3);
  assert.equal(metrics.upcomingFollowUps.length, 1);
  assert.equal(metrics.upcomingFollowUps[0].id, 'app_active');

  const feed = buildRecentActivityFeed({
    resumes,
    evidenceItems,
    savedJobs,
    roadmaps,
    applications,
    activityEvents,
    limit: 5,
  });
  assert.equal(feed.length, 5);
  assert.equal(feed[0].id, 'act_act_1');

  const nextAction = computeRecommendedNextAction({
    profile: {
      uid: 'user_abc',
      displayName: 'Aarav',
      email: 'aarav@example.com',
      emailVerified: true,
      targetRole: 'Backend Engineer Intern',
      experienceLevel: 'student',
      preferredLocations: ['Bengaluru'],
      preferredJobTypes: ['internship'],
      remotePreference: 'any',
      onboardingCompleted: true,
    },
    resumes,
    evidenceItems,
    savedJobs,
    roadmaps,
    applications,
  });
  assert.equal(nextAction.to, '/roadmap');
});

test('Privacy preferences validation enforces valid retention modes', () => {
  const valid = sanitizePrivacyPreferencesInput({
    defaultResumeRetention: 'include_redacted_text',
    allowAiProcessingByDefault: true,
    recordActivityHistory: false,
  });
  assert.equal(valid.valid, true);

  const invalid = sanitizePrivacyPreferencesInput({
    defaultResumeRetention: 'store_raw_pdf' as unknown as 'structured_only',
    allowAiProcessingByDefault: false,
    recordActivityHistory: true,
  });
  assert.equal(invalid.valid, false);
});

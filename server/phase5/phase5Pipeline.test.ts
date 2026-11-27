import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeJobSkillGaps,
  assessSubmittedEvidence,
  buildDeterministicRoadmapTasks,
  normalizeSkillKey,
  type EvidenceLike,
} from '../../src/lib/phase5Engine.ts';
import {
  ROADMAP_CONSTRAINTS,
  recomputeRoadmapCounts,
  sanitizeRoadmapForStorage,
} from '../../src/lib/phase5Types.ts';
import {
  fetchLearningResourcesForSkills,
  getOfficialResourcesForSkill,
  isYouTubeApiConfigured,
} from './learningResources.ts';
import {
  generateGapCoachingWithGemini,
  tailorRoadmapTasksWithGemini,
} from './geminiCoach.ts';
import { lookupLiveJobById, searchLiveJobs } from '../jobs/jobProviders.ts';

test('normalizeSkillKey canonicalizes common aliases without collapsing unrelated skills', () => {
  assert.equal(normalizeSkillKey('Postgres'), 'postgresql');
  assert.equal(normalizeSkillKey('PostgreSQL'), 'postgresql');
  assert.equal(normalizeSkillKey('K8s'), 'kubernetes');
  assert.equal(normalizeSkillKey('Golang'), 'go');
  assert.equal(normalizeSkillKey('ReactJS'), 'react');
  assert.equal(normalizeSkillKey('TS'), 'typescript');
  assert.notEqual(normalizeSkillKey('SQL'), normalizeSkillKey('PostgreSQL'));
});

test('analyzeJobSkillGaps classifies SUPPORTED, CLAIMED_BUT_WEAK, and ABSENT honestly with zero employability scores', () => {
  const realLikeJob = {
    id: 'greenhouse_razorpay_999',
    title: 'Software Engineer I - Backend',
    company: 'Razorpay',
    location: 'Bengaluru, India',
    sourceName: 'Greenhouse API (Razorpay)',
    retrievedAt: '2026-11-26T00:00:00.000Z',
    requiredSkills: ['Go', 'PostgreSQL', 'Docker', 'Kubernetes'],
  };

  const userEvidence: EvidenceLike[] = [
    {
      id: 'ev_1',
      skill: 'Golang',
      sourceSection: 'projects',
      projectName: 'Payment Webhook Relay',
      description: 'Built concurrent webhook dispatcher with retry queue in Go.',
      evidenceText: 'Implemented Go HTTP worker pool with race-free unit tests.',
      evidenceUrl: 'https://github.com/student/webhook-relay',
      assessmentState: 'SUPPORTED',
      confirmationStatus: 'confirmed',
    },
    {
      id: 'ev_2',
      skill: 'Postgres',
      sourceSection: 'technical_skills',
      projectName: '',
      description: '',
      evidenceText: 'Listed under Technical Skills: Postgres, Git',
      evidenceUrl: '',
      assessmentState: 'CLAIMED_BUT_WEAK',
      confirmationStatus: 'unreviewed',
    },
  ];

  const analysis = analyzeJobSkillGaps(realLikeJob, userEvidence);

  assert.equal(analysis.summary.totalRequiredSkills, 4);
  assert.equal(analysis.summary.supportedCount, 1);
  assert.equal(analysis.summary.weakCount, 1);
  assert.equal(analysis.summary.absentCount, 2);

  // Confirm no employability score field exists
  assert.equal('employabilityScore' in analysis, false);
  assert.equal('matchPercentage' in analysis, false);

  const goMatch = analysis.matches.find((m) => m.skill === 'Go');
  const pgMatch = analysis.matches.find((m) => m.skill === 'PostgreSQL');
  const dockerMatch = analysis.matches.find((m) => m.skill === 'Docker');

  assert.equal(goMatch?.state, 'SUPPORTED');
  assert.equal(goMatch?.supportingQuotes.length, 1);
  assert.equal(goMatch?.supportingQuotes[0].projectName, 'Payment Webhook Relay');

  assert.equal(pgMatch?.state, 'CLAIMED_BUT_WEAK');
  assert.equal(dockerMatch?.state, 'ABSENT');
  assert.match(dockerMatch?.explanation || '', /ABSENT does not mean you lack/i);
});

test('End-to-end flow: selecting a REAL live job -> gap analysis -> roadmap creation -> task completion -> submitting new evidence -> reassessment flips gap to SUPPORTED', async () => {
  // 1. Fetch a real live job with extracted technical skills from a live permitted provider
  const liveSearch = await searchLiveJobs({
    provider: 'direct_ats',
    company: 'razorpay',
    q: 'engineer',
    page: 1,
    pageSize: 10,
  });
  const targetJob = liveSearch.jobs.find((j) => j.requiredSkills.length >= 2);
  assert.ok(targetJob, 'Expected at least one live Razorpay engineering job with extracted skills');

  // Verify direct single-job lookup resolves the same real listing
  const lookedUp = await lookupLiveJobById(targetJob.id);
  assert.ok(lookedUp);
  assert.equal(lookedUp.id, targetJob.id);
  assert.equal(lookedUp.company, 'Razorpay');

  // 2. Start with a realistic user Evidence Profile supporting only the 1st skill, leaving remaining skills as gaps
  const firstSkill = targetJob.requiredSkills[0];
  const gapSkill = targetJob.requiredSkills[1];
  const evidenceProfile: EvidenceLike[] = [
    {
      id: 'ev_existing_1',
      skill: firstSkill,
      sourceSection: 'projects',
      projectName: 'Campus Service Platform',
      description: `Built production-style service using ${firstSkill}.`,
      evidenceText: `Implemented core API endpoints and automated tests using ${firstSkill}.`,
      evidenceUrl: 'https://github.com/student/campus-service',
      assessmentState: 'SUPPORTED',
      confirmationStatus: 'confirmed',
    },
  ];

  // 3. Identify gaps
  const beforeAnalysis = analyzeJobSkillGaps(lookedUp, evidenceProfile);
  assert.equal(
    beforeAnalysis.matches.find((m) => m.skill === firstSkill)?.state,
    'SUPPORTED'
  );
  assert.equal(
    beforeAnalysis.matches.find((m) => m.skill === gapSkill)?.state,
    'ABSENT'
  );

  // 4. Create job-grounded roadmap strictly from real gaps
  const generatedTasks = buildDeterministicRoadmapTasks(beforeAnalysis);
  assert.ok(generatedTasks.length >= 1);
  assert.equal(
    generatedTasks.some((t) => t.skill === firstSkill),
    false,
    'Supported skills should not generate gap tasks'
  );
  const gapTask = generatedTasks.find((t) => t.skill === gapSkill);
  assert.ok(gapTask, `Expected a roadmap task for real gap skill "${gapSkill}"`);
  assert.equal(gapTask.status, 'todo');

  // Validate Firestore roadmap payload sanitization
  const sanitizedRoadmap = sanitizeRoadmapForStorage({
    uid: 'user_verified_123',
    targetRole: `${lookedUp.title} — ${lookedUp.company}`,
    targetJobIds: [lookedUp.id],
    tasks: generatedTasks,
  });
  assert.equal(sanitizedRoadmap.valid, true);
  if (!sanitizedRoadmap.valid) return;
  assert.equal(sanitizedRoadmap.data.completedTaskCount, 0);
  assert.equal(sanitizedRoadmap.data.totalTaskCount, generatedTasks.length);

  // 5. Submit new concrete project evidence for gapSkill and run deterministic reassessment
  const reassessment = assessSubmittedEvidence({
    skill: gapSkill,
    projectName: `${gapSkill} Portfolio Service`,
    evidenceText: `Built and deployed a tested ${gapSkill} module with automated unit tests, schema validation, and clear README benchmarks.`,
    description: 'Verified locally with integration tests and documented trade-offs.',
    evidenceUrl: 'https://github.com/student/gap-skill-project',
    evidenceType: 'project',
  });
  assert.equal(reassessment.recommendedState, 'SUPPORTED');

  // Also verify thin evidence without specifics or URL stays CLAIMED_BUT_WEAK
  const weakAssessment = assessSubmittedEvidence({
    skill: gapSkill,
    projectName: '',
    evidenceText: `Knows ${gapSkill}`,
    description: '',
    evidenceUrl: '',
    evidenceType: 'resume_bullet',
  });
  assert.equal(weakAssessment.recommendedState, 'CLAIMED_BUT_WEAK');

  // 6. Complete the task with linked evidence and recompute counts
  const updatedTasks = sanitizedRoadmap.data.tasks.map((t) =>
    t.id === gapTask.id
      ? {
          ...t,
          status: 'completed' as const,
          completedAt: new Date().toISOString(),
          linkedEvidenceId: 'ev_new_submitted_2',
          evidenceUrl: 'https://github.com/student/gap-skill-project',
        }
      : t
  );
  const counts = recomputeRoadmapCounts(updatedTasks);
  assert.equal(counts.completedTaskCount, 1);
  assert.equal(counts.totalTaskCount, generatedTasks.length);

  // 7. Re-run gap analysis with newly submitted evidence -> gapSkill transitions ABSENT -> SUPPORTED
  const updatedEvidence: EvidenceLike[] = [
    ...evidenceProfile,
    {
      id: 'ev_new_submitted_2',
      skill: gapSkill,
      sourceSection: 'projects',
      projectName: `${gapSkill} Portfolio Service`,
      description: 'Verified locally with integration tests.',
      evidenceText: `Built and deployed a tested ${gapSkill} module with automated unit tests.`,
      evidenceUrl: 'https://github.com/student/gap-skill-project',
      assessmentState: reassessment.recommendedState,
      confirmationStatus: 'confirmed',
    },
  ];

  const afterAnalysis = analyzeJobSkillGaps(lookedUp, updatedEvidence);
  assert.equal(
    afterAnalysis.matches.find((m) => m.skill === gapSkill)?.state,
    'SUPPORTED'
  );
  assert.equal(afterAnalysis.summary.supportedCount, beforeAnalysis.summary.supportedCount + 1);
  assert.equal(afterAnalysis.summary.absentCount, beforeAnalysis.summary.absentCount - 1);
});

test('sanitizeRoadmapForStorage enforces Firestore constraints and strips unsafe URLs', () => {
  const res = sanitizeRoadmapForStorage({
    uid: 'uid_abc',
    targetRole: 'Backend Engineer — Stripe',
    targetJobIds: ['greenhouse_stripe_1'],
    tasks: [
      {
        id: 'task_docker_1',
        skill: 'Docker',
        gapState: 'ABSENT',
        title: 'Containerize API with multi-stage Dockerfile',
        deliverable: 'GitHub repo',
        acceptanceCriteria: ['Multi-stage build', 'Non-root user'],
        estimatedHours: 6,
        status: 'completed',
        evidenceUrl: 'javascript:alert(1)',
        linkedEvidenceId: 'ev_123',
      },
    ],
  });

  assert.equal(res.valid, true);
  if (res.valid) {
    assert.equal(res.data.tasks[0].evidenceUrl, '');
    assert.equal(res.data.completedTaskCount, 1);
    assert.equal(res.data.totalTaskCount, 1);
    assert.ok(res.data.tasks.length <= ROADMAP_CONSTRAINTS.TASKS_MAX_ITEMS);
  }

  const invalid = sanitizeRoadmapForStorage({
    uid: 'uid_abc',
    targetRole: 'Backend Engineer',
    targetJobIds: [],
    tasks: [],
  });
  assert.equal(invalid.valid, false);
});

test('Verified learning resources return authentic official docs and honest unconfigured YouTube state without fake links', async () => {
  const pgDocs = getOfficialResourcesForSkill('PostgreSQL');
  assert.ok(pgDocs.length >= 1);
  assert.ok(pgDocs.every((r) => r.url.startsWith('https://')));

  // Unknown/obscure skill returns zero invented official docs
  const unknownDocs = getOfficialResourcesForSkill('NonExistentFakeFrameworkXYZ123');
  assert.equal(unknownDocs.length, 0);

  const response = await fetchLearningResourcesForSkills(['Docker', 'PostgreSQL']);
  assert.equal(response.bundles.length, 2);
  assert.ok(response.bundles[0].officialResources.length >= 1);
  assert.ok(response.bundles[0].youtubeSearchFallbackUrl.startsWith('https://www.youtube.com/results?search_query='));

  if (!isYouTubeApiConfigured()) {
    assert.equal(response.youtubeConfigured, false);
    assert.equal(response.bundles[0].youtubeStatus, 'not_configured');
    assert.equal(response.bundles[0].youtubeVideos.length, 0);
    assert.match(response.bundles[0].youtubeNotice, /YOUTUBE_API_KEY/);
  }
});

test('Optional Gemini coach and roadmap tailor remain strictly deterministic when not requested', async () => {
  const analysis = analyzeJobSkillGaps(
    {
      id: 'test_1',
      title: 'Backend Engineer',
      company: 'Razorpay',
      location: 'Bengaluru',
      sourceName: 'Greenhouse',
      retrievedAt: new Date().toISOString(),
      requiredSkills: ['Go', 'Docker'],
    },
    []
  );

  const coach = await generateGapCoachingWithGemini(analysis, false);
  assert.equal(coach.aiUsed, false);
  assert.equal(coach.aiStatus, 'not_requested');

  const baseTasks = buildDeterministicRoadmapTasks(analysis);
  const tailored = await tailorRoadmapTasksWithGemini(baseTasks, 'Backend Engineer', 'Razorpay', false);
  assert.equal(tailored.aiUsed, false);
  assert.equal(tailored.aiStatus, 'not_requested');
  assert.equal(tailored.tasks.length, baseTasks.length);
});

import { isSafeHttpUrl, type StoredEvidenceItem } from './evidenceTypes.ts';
import type {
  EvidenceReassessmentResult,
  JobGapAnalysisResult,
  RoadmapTask,
  SkillEvidenceMatch,
} from './phase5Types.ts';

/**
 * Maps common technical skill aliases to canonical lowercase comparison keys
 * so a user's evidence for "Postgres" accurately matches a job mentioning "PostgreSQL".
 */
const SKILL_ALIASES: Record<string, string> = {
  js: 'javascript',
  es6: 'javascript',
  ecmascript: 'javascript',
  ts: 'typescript',
  py: 'python',
  python3: 'python',
  'c++': 'cpp',
  cplusplus: 'cpp',
  'c#': 'csharp',
  golang: 'go',
  'go language': 'go',
  postgres: 'postgresql',
  psql: 'postgresql',
  mongo: 'mongodb',
  reactjs: 'react',
  'react.js': 'react',
  nextjs: 'next.js',
  'next js': 'next.js',
  vuejs: 'vue.js',
  'vue js': 'vue.js',
  vue: 'vue.js',
  nodejs: 'node.js',
  'node js': 'node.js',
  node: 'node.js',
  expressjs: 'express.js',
  'express.js': 'express.js',
  express: 'express.js',
  springboot: 'spring boot',
  'spring-boot': 'spring boot',
  tailwind: 'tailwind css',
  tailwindcss: 'tailwind css',
  html: 'html/css',
  css: 'html/css',
  html5: 'html/css',
  css3: 'html/css',
  rest: 'rest apis',
  'rest api': 'rest apis',
  'restful apis': 'rest apis',
  'restful api': 'rest apis',
  k8s: 'kubernetes',
  'amazon web services': 'aws',
  gcp: 'google cloud (gcp)',
  'google cloud': 'google cloud (gcp)',
  'google cloud platform': 'google cloud (gcp)',
  firestore: 'firebase',
  github: 'git',
  gitlab: 'git',
  'github actions': 'ci/cd',
  jenkins: 'ci/cd',
  ml: 'machine learning',
  dl: 'deep learning',
  pyspark: 'spark',
  'apache spark': 'spark',
  dsa: 'data structures & algorithms',
  'data structures': 'data structures & algorithms',
  algorithms: 'data structures & algorithms',
  jest: 'unit testing',
  pytest: 'unit testing',
  junit: 'unit testing',
  vitest: 'unit testing',
  'unit tests': 'unit testing',
  testing: 'unit testing',
};

export function normalizeSkillKey(rawSkill: string): string {
  const cleaned = String(rawSkill || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (SKILL_ALIASES[cleaned]) return SKILL_ALIASES[cleaned];
  return cleaned;
}

export interface JobMatchSubject {
  id: string;
  title: string;
  company: string;
  location: string;
  sourceName: string;
  retrievedAt: string;
  requiredSkills: string[];
}

export type EvidenceLike = Pick<
  StoredEvidenceItem,
  | 'id'
  | 'skill'
  | 'sourceSection'
  | 'projectName'
  | 'description'
  | 'evidenceText'
  | 'evidenceUrl'
  | 'assessmentState'
  | 'confirmationStatus'
>;

/**
 * Matches a real job's extracted required skills against the user's actual Evidence Profile.
 * Uses ONLY the three strict states: SUPPORTED, CLAIMED_BUT_WEAK, ABSENT.
 * Never fabricates employability scores, percentages, or hiring probabilities.
 */
export function analyzeJobSkillGaps(
  job: JobMatchSubject,
  evidenceItems: EvidenceLike[]
): JobGapAnalysisResult {
  const seenJobSkillKeys = new Set<string>();
  const uniqueRequiredSkills: string[] = [];
  for (const sk of job.requiredSkills || []) {
    const trimmed = String(sk || '').trim();
    const key = normalizeSkillKey(trimmed);
    if (!trimmed || !key || seenJobSkillKeys.has(key)) continue;
    seenJobSkillKeys.add(key);
    uniqueRequiredSkills.push(trimmed);
  }

  // Group user's evidence items by normalized skill key
  const evidenceByKey = new Map<string, EvidenceLike[]>();
  for (const item of evidenceItems) {
    const key = normalizeSkillKey(item.skill);
    if (!key) continue;
    const list = evidenceByKey.get(key) || [];
    list.push(item);
    evidenceByKey.set(key, list);
  }

  const matches: SkillEvidenceMatch[] = [];
  let supportedCount = 0;
  let weakCount = 0;
  let absentCount = 0;
  let confirmedEvidenceCount = 0;
  let unreviewedEvidenceCount = 0;

  for (const requiredSkill of uniqueRequiredSkills) {
    const key = normalizeSkillKey(requiredSkill);
    const directMatches = evidenceByKey.get(key) || [];

    // Also allow exact word containment across multi-word skills (e.g. "PostgreSQL" matching "SQL" only as partial? No — keep exact canonical key match so we never falsely claim SQL proves PostgreSQL!)
    const matched = directMatches;

    if (matched.length === 0) {
      absentCount += 1;
      matches.push({
        skill: requiredSkill,
        state: 'ABSENT',
        matchedEvidenceIds: [],
        matchedSkills: [],
        supportingQuotes: [],
        explanation:
          'Not demonstrated in your supplied Evidence Profile. ABSENT does not mean you lack this skill—it means no project, internship, or artifact currently demonstrates it.',
        recommendedNextStep:
          'If you have already used this skill, submit project or repository evidence. Otherwise, add a build task to your Career Roadmap and review official documentation.',
      });
      continue;
    }

    const hasSupported = matched.some((m) => m.assessmentState === 'SUPPORTED');
    const hasWeak = matched.some((m) => m.assessmentState === 'CLAIMED_BUT_WEAK');
    const finalState = hasSupported
      ? 'SUPPORTED'
      : hasWeak
        ? 'CLAIMED_BUT_WEAK'
        : 'ABSENT';

    if (finalState === 'SUPPORTED') supportedCount += 1;
    else if (finalState === 'CLAIMED_BUT_WEAK') weakCount += 1;
    else absentCount += 1;

    for (const m of matched) {
      if (m.confirmationStatus === 'confirmed' || m.confirmationStatus === 'edited') {
        confirmedEvidenceCount += 1;
      } else {
        unreviewedEvidenceCount += 1;
      }
    }

    const supportingQuotes = matched.map((m) => ({
      evidenceId: m.id,
      skill: m.skill,
      sourceSection: m.sourceSection,
      projectName: m.projectName || '',
      evidenceText: m.evidenceText || m.description || '',
      evidenceUrl: m.evidenceUrl || '',
      confirmationStatus: m.confirmationStatus,
    }));

    const explanation =
      finalState === 'SUPPORTED'
        ? `Demonstrated in ${matched.filter((m) => m.assessmentState === 'SUPPORTED').length} evidence record(s) from your Evidence Profile.`
        : finalState === 'CLAIMED_BUT_WEAK'
          ? 'Listed or mentioned in your Evidence Profile, but lacks concrete implementation details, measurable outcomes, or a verifiable project/repository link.'
          : 'Currently recorded as ABSENT in your Evidence Profile (not yet demonstrated with supplied evidence).';

    const recommendedNextStep =
      finalState === 'SUPPORTED'
        ? 'Keep your linked repository/demo active and be prepared to walk through design trade-offs in interviews.'
        : finalState === 'CLAIMED_BUT_WEAK'
          ? `Strengthen this claim by linking a concrete project, pull request, or implementation summary demonstrating ${requiredSkill} in practice.`
          : `Build a focused, verifiable mini-project using ${requiredSkill} or submit existing project evidence.`;

    matches.push({
      skill: requiredSkill,
      state: finalState,
      matchedEvidenceIds: matched.map((m) => m.id),
      matchedSkills: Array.from(new Set(matched.map((m) => m.skill))),
      supportingQuotes,
      explanation,
      recommendedNextStep,
    });
  }

  // Sort: ABSENT and CLAIMED_BUT_WEAK first or grouped clearly? Keep SUPPORTED -> CLAIMED_BUT_WEAK -> ABSENT for readable audit order.
  const orderRank: Record<string, number> = {
    SUPPORTED: 0,
    CLAIMED_BUT_WEAK: 1,
    ABSENT: 2,
  };
  matches.sort((a, b) => {
    const rankDiff = orderRank[a.state] - orderRank[b.state];
    if (rankDiff !== 0) return rankDiff;
    return a.skill.localeCompare(b.skill);
  });

  return {
    jobId: job.id,
    jobTitle: job.title,
    company: job.company,
    location: job.location,
    sourceName: job.sourceName,
    retrievedAt: job.retrievedAt,
    requiredSkills: uniqueRequiredSkills,
    matches,
    summary: {
      totalRequiredSkills: uniqueRequiredSkills.length,
      supportedCount,
      weakCount,
      absentCount,
      confirmedEvidenceCount,
      unreviewedEvidenceCount,
    },
    noSkillsExtracted: uniqueRequiredSkills.length === 0,
    disclaimer:
      'EvidenceLens compares only the technical skills explicitly mentioned in this real job listing against your saved Evidence Profile. It never generates employability scores or hiring predictions. ABSENT means not yet demonstrated in supplied evidence.',
  };
}

interface SkillProjectBlueprint {
  buildTitle: string;
  strengthenTitle: string;
  deliverable: string;
  criteria: string[];
  hours: number;
}

const SKILL_PROJECT_BLUEPRINTS: Record<string, SkillProjectBlueprint> = {
  python: {
    buildTitle: 'Build a typed Python CLI & REST data utility with pytest coverage',
    strengthenTitle: 'Add automated pytest suites, type hints, and structured error handling to your Python project',
    deliverable: 'GitHub repository with Python package, README architecture notes, and passing pytest suite',
    criteria: [
      'Use Python 3 type annotations and clean modular functions',
      'Include at least 8 unit tests passing via pytest covering edge cases',
      'Document setup, CLI/API usage, and trade-offs in README.md',
    ],
    hours: 8,
  },
  java: {
    buildTitle: 'Build a modular Java service with collections, concurrency, and JUnit 5 tests',
    strengthenTitle: 'Strengthen Java evidence with JUnit 5 test coverage and exception-handling documentation',
    deliverable: 'Public Maven/Gradle Java repository with passing JUnit tests and design README',
    criteria: [
      'Implement clean domain classes and service layer in Java 17+',
      'Write JUnit 5 unit tests covering happy paths and invalid inputs',
      'Include runnable build/test commands in README.md',
    ],
    hours: 10,
  },
  javascript: {
    buildTitle: 'Build an interactive browser app with async API fetching and clean state handling',
    strengthenTitle: 'Document async error handling, state architecture, and unit tests in your JavaScript project',
    deliverable: 'Deployed web app + GitHub repository demonstrating modular ES6+ JavaScript',
    criteria: [
      'Handle loading, empty, and API error states cleanly without unhandled rejections',
      'Organize business logic into pure testable ES modules',
      'Publish live demo URL or runnable local instructions in README.md',
    ],
    hours: 8,
  },
  typescript: {
    buildTitle: 'Build a strictly typed TypeScript app with discriminated unions and schema validation',
    strengthenTitle: 'Enable strict TypeScript compiler checks (no any) and document shared type contracts',
    deliverable: 'GitHub repository passing tsc --noEmit in strict mode with typed API boundaries',
    criteria: [
      'Zero TypeScript errors under strict: true',
      'Validate external/API payloads at runtime before narrowing types',
      'Include unit tests verifying typed domain helpers',
    ],
    hours: 8,
  },
  react: {
    buildTitle: 'Build a multi-view React application with accessible forms, routing, and live API state',
    strengthenTitle: 'Strengthen React evidence with component tests, accessibility checks, and state breakdown',
    deliverable: 'Live React app + repository showing custom hooks, error boundaries, and clean routing',
    criteria: [
      'Implement controlled forms with inline validation and accessible labels',
      'Extract reusable state/data hooks and handle loading/error states cleanly',
      'Document component hierarchy and key state decisions in README.md',
    ],
    hours: 10,
  },
  'node.js': {
    buildTitle: 'Build a Node.js Express REST API with validation, auth middleware, and automated tests',
    strengthenTitle: 'Add request validation, structured error codes, and endpoint tests to your Node.js service',
    deliverable: 'GitHub repository with Express/Node.js backend, OpenAPI/README contract, and integration tests',
    criteria: [
      'Implement input validation and proper HTTP status codes (400/401/404/500)',
      'Keep secrets in environment variables with a documented .env.example',
      'Write automated endpoint tests verifying auth and validation paths',
    ],
    hours: 10,
  },
  sql: {
    buildTitle: 'Design a normalized relational schema with indexed queries and aggregation reports',
    strengthenTitle: 'Document SQL schema design, query execution plans (EXPLAIN), and index trade-offs',
    deliverable: 'SQL migration files, seed dataset, analytical queries, and EXPLAIN benchmark notes in GitHub',
    criteria: [
      'Create normalized tables with primary keys, foreign keys, and constraints',
      'Write JOIN, GROUP BY, and window-function queries solving realistic questions',
      'Capture EXPLAIN output before and after adding a targeted index',
    ],
    hours: 8,
  },
  postgresql: {
    buildTitle: 'Build a PostgreSQL-backed service with migrations, transactions, and indexed search',
    strengthenTitle: 'Strengthen PostgreSQL evidence with migration scripts, transactions, and query tuning notes',
    deliverable: 'Repository containing PostgreSQL schema migrations, transactional write logic, and EXPLAIN notes',
    criteria: [
      'Use parameterized queries only (zero string-concatenated SQL)',
      'Implement an atomic transaction with rollback on failure',
      'Document indexing strategy for top read queries in README.md',
    ],
    hours: 9,
  },
  docker: {
    buildTitle: 'Containerize a full-stack service with multi-stage Dockerfile and docker-compose',
    strengthenTitle: 'Optimize your Dockerfile with multi-stage builds, non-root user, and healthchecks',
    deliverable: 'GitHub repository with multi-stage Dockerfile, .dockerignore, docker-compose.yml, and run guide',
    criteria: [
      'Use a multi-stage build to minimize final image size',
      'Run the container as a non-root user and expose a working healthcheck',
      'Verify one-command startup with docker compose up',
    ],
    hours: 6,
  },
  kubernetes: {
    buildTitle: 'Deploy a containerized microservice to local Kubernetes (minikube/kind) with probes',
    strengthenTitle: 'Add liveness/readiness probes, resource limits, and ConfigMap/Secret manifests to K8s YAML',
    deliverable: 'GitHub repo with Deployment, Service, ConfigMap manifests, and kubectl verification log',
    criteria: [
      'Define Deployment with CPU/memory requests & limits plus readiness/liveness probes',
      'Separate configuration from container images via ConfigMaps',
      'Document rolling update and rollback steps verified locally',
    ],
    hours: 10,
  },
  aws: {
    buildTitle: 'Deploy a small cloud-native app or serverless API using IAM least-privilege and IaC notes',
    strengthenTitle: 'Document AWS architecture diagram, IAM least-privilege policies, and cost guardrails',
    deliverable: 'Repository with architecture diagram, deployment scripts/templates, and live or tested endpoint',
    criteria: [
      'Follow IAM least-privilege principles without hardcoded credentials',
      'Document networking, storage, and logging setup (e.g. CloudWatch)',
      'Include clear teardown steps to avoid unintended cloud charges',
    ],
    hours: 10,
  },
  go: {
    buildTitle: 'Build a concurrent Go HTTP service with context cancellation and table-driven tests',
    strengthenTitle: 'Strengthen Go evidence with table-driven tests, benchmarks, and graceful shutdown',
    deliverable: 'Public Go module repository passing go test -race ./... with clean README',
    criteria: [
      'Implement HTTP handlers using standard library net/http and context timeouts',
      'Write table-driven tests passing under go test -race ./...',
      'Handle errors explicitly without panics in request paths',
    ],
    hours: 10,
  },
  'system design': {
    buildTitle: 'Author a concrete System Design RFC + working prototype for a rate limiter or URL shortener',
    strengthenTitle: 'Expand your system design notes with capacity estimates, failure modes, and bottleneck benchmarks',
    deliverable: 'GitHub repo with architecture RFC (diagrams + trade-offs) and runnable prototype implementation',
    criteria: [
      'Document API contract, data model, scaling bottlenecks, and failure handling',
      'Implement a runnable core component (e.g., token-bucket limiter or caching layer)',
      'Include measured local latency/throughput numbers',
    ],
    hours: 10,
  },
  'rest apis': {
    buildTitle: 'Build a documented REST API with pagination, filtering, and automated integration tests',
    strengthenTitle: 'Add OpenAPI/README endpoint docs, consistent error payloads, and pagination tests',
    deliverable: 'Repository with versioned REST endpoints, curl/HTTP test examples, and automated tests',
    criteria: [
      'Use semantic HTTP verbs, status codes, and consistent JSON error schemas',
      'Implement pagination and input validation on collection routes',
      'Verify endpoints with automated tests covering both success and error cases',
    ],
    hours: 7,
  },
  git: {
    buildTitle: 'Demonstrate clean Git workflow with feature branches, PR reviews, and CI checks',
    strengthenTitle: 'Clean up commit history, add PR templates, and configure automated lint/test checks on push',
    deliverable: 'Public GitHub repository with clean atomic commits, branch history, and working CI workflow',
    criteria: [
      'Use descriptive, scoped commits rather than monolithic dumps',
      'Include a clear README, .gitignore, and contributing/setup steps',
      'Demonstrate at least one pull request with passing automated checks',
    ],
    hours: 4,
  },
};

/**
 * Deterministically generates practical, job-grounded Career Roadmap tasks
 * strictly from real CLAIMED_BUT_WEAK and ABSENT gaps for a target job.
 */
export function buildDeterministicRoadmapTasks(analysis: JobGapAnalysisResult): RoadmapTask[] {
  const gaps = analysis.matches.filter(
    (m) => m.state === 'CLAIMED_BUT_WEAK' || m.state === 'ABSENT'
  );

  // Prioritize CLAIMED_BUT_WEAK first (fastest wins to convert to SUPPORTED), then ABSENT
  const orderedGaps = [
    ...gaps.filter((g) => g.state === 'CLAIMED_BUT_WEAK'),
    ...gaps.filter((g) => g.state === 'ABSENT'),
  ].slice(0, 12);

  return orderedGaps.map((gap, idx) => {
    const key = normalizeSkillKey(gap.skill);
    const bp = SKILL_PROJECT_BLUEPRINTS[key];
    const isWeak = gap.state === 'CLAIMED_BUT_WEAK';
    const slug = key.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || `skill_${idx + 1}`;
    const taskId = `task_${slug}_${idx + 1}`;

    if (bp) {
      return {
        id: taskId,
        skill: gap.skill,
        gapState: isWeak ? 'CLAIMED_BUT_WEAK' : 'ABSENT',
        title: isWeak ? bp.strengthenTitle : bp.buildTitle,
        description: isWeak
          ? `${gap.skill} is mentioned for ${analysis.jobTitle} at ${analysis.company}, and currently appears as CLAIMED_BUT_WEAK in your Evidence Profile. Strengthen it with a concrete, verifiable artifact.`
          : `${gap.skill} is listed in ${analysis.jobTitle} at ${analysis.company}, and is not yet demonstrated in your supplied Evidence Profile (ABSENT). Build a focused project artifact to prove practical capability.`,
        deliverable: bp.deliverable,
        acceptanceCriteria: bp.criteria,
        estimatedHours: isWeak ? Math.max(3, Math.round(bp.hours * 0.6)) : bp.hours,
        status: 'todo',
        completedAt: '',
        linkedEvidenceId: '',
        evidenceUrl: '',
        jobId: analysis.jobId,
        jobTitle: analysis.jobTitle,
        company: analysis.company,
      };
    }

    return {
      id: taskId,
      skill: gap.skill,
      gapState: isWeak ? 'CLAIMED_BUT_WEAK' : 'ABSENT',
      title: isWeak
        ? `Strengthen ${gap.skill} evidence with concrete implementation details and verification link`
        : `Build a focused portfolio mini-project demonstrating ${gap.skill}`,
      description: isWeak
        ? `${gap.skill} appears in ${analysis.jobTitle} at ${analysis.company}. Your Evidence Profile currently marks it CLAIMED_BUT_WEAK—add measurable implementation specifics, tests, or a public repository link.`
        : `${gap.skill} appears in ${analysis.jobTitle} at ${analysis.company} and is not yet demonstrated in your supplied evidence (ABSENT). Review official documentation and build a verifiable sample artifact.`,
      deliverable: `Public repository or documented project write-up demonstrating practical ${gap.skill} usage with runnable setup instructions.`,
      acceptanceCriteria: [
        `Implement a real feature or module using ${gap.skill} (not just a copy-pasted snippet)`,
        `Include automated tests or reproducible verification steps showing ${gap.skill} working end-to-end`,
        'Document architecture choices, trade-offs, and limitations clearly in README.md',
      ],
      estimatedHours: isWeak ? 5 : 8,
      status: 'todo',
      completedAt: '',
      linkedEvidenceId: '',
      evidenceUrl: '',
      jobId: analysis.jobId,
      jobTitle: analysis.jobTitle,
      company: analysis.company,
    };
  });
}

const ACTION_VERBS_REGEX =
  /\b(?:built|implemented|designed|developed|deployed|architected|engineered|created|migrated|optimized|automated|integrated|tested|authored|shipped|configured|containerized|refactored)\b/i;

const TECHNICAL_DEPTH_REGEX =
  /\b(?:api|endpoint|database|schema|query|index|test|pytest|jest|junit|docker|ci\/cd|github|repo|repository|latency|throughput|auth|authentication|cache|queue|pipeline|component|hook|migration|benchmark|deployment)\b/i;

/**
 * Transparent deterministic reassessment for newly submitted user evidence.
 * Evaluates whether concrete implementation specifics or a verifiable link are present.
 */
export function assessSubmittedEvidence(input: {
  skill: string;
  projectName: string;
  evidenceText: string;
  description: string;
  evidenceUrl: string;
  evidenceType: string;
}): EvidenceReassessmentResult {
  const combinedText = `${input.projectName} ${input.evidenceText} ${input.description}`.trim();
  const url = input.evidenceUrl.trim();
  const hasSafeUrl = Boolean(url && isSafeHttpUrl(url));
  const hasActionVerb = ACTION_VERBS_REGEX.test(combinedText);
  const hasTechnicalDepth = TECHNICAL_DEPTH_REGEX.test(combinedText);
  const hasSubstantiveDetail = combinedText.length >= 65;
  const mentionsSkill =
    input.skill.trim().length >= 2 &&
    combinedText.toLowerCase().includes(input.skill.trim().toLowerCase().split(/[\s/(]+/)[0]);

  const signalsDetected: string[] = [];
  const suggestionsToStrengthen: string[] = [];

  if (hasSafeUrl) signalsDetected.push('Includes verifiable http(s) artifact link');
  else suggestionsToStrengthen.push('Add a public GitHub repository, pull request, or live demo URL.');

  if (input.projectName.trim().length >= 3) {
    signalsDetected.push('Named project or deliverable provided');
  } else {
    suggestionsToStrengthen.push('Provide a specific project, internship, or artifact name.');
  }

  if (hasActionVerb) signalsDetected.push('Describes concrete implementation action');
  else suggestionsToStrengthen.push('State what you specifically built, tested, or deployed.');

  if (hasTechnicalDepth) signalsDetected.push('Contains concrete engineering/testing specifics');
  else suggestionsToStrengthen.push('Mention technical specifics (APIs, schema, tests, or trade-offs).');

  if (hasSubstantiveDetail) signalsDetected.push('Sufficient detail for technical review');
  else suggestionsToStrengthen.push('Expand your evidence summary to at least 1–2 concrete sentences.');

  if (mentionsSkill) signalsDetected.push(`Explicitly connects artifact to ${input.skill.trim()}`);

  const strongCount =
    (hasSafeUrl ? 2 : 0) +
    (hasActionVerb ? 1 : 0) +
    (hasTechnicalDepth ? 1 : 0) +
    (hasSubstantiveDetail ? 1 : 0) +
    (input.projectName.trim().length >= 3 ? 1 : 0);

  if (strongCount >= 3 && (hasSubstantiveDetail || hasSafeUrl)) {
    return {
      recommendedState: 'SUPPORTED',
      explanation: `Recommended SUPPORTED: ${signalsDetected.join('; ')}.`,
      signalsDetected,
      suggestionsToStrengthen,
    };
  }

  return {
    recommendedState: 'CLAIMED_BUT_WEAK',
    explanation:
      'Recommended CLAIMED_BUT_WEAK: add concrete implementation details or a verifiable project/repository link to clearly demonstrate this skill.',
    signalsDetected,
    suggestionsToStrengthen,
  };
}

import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import {
  TokenVerificationError,
  verifyFirebaseIdToken,
  type VerifiedFirebaseToken,
} from './server/auth/verifyFirebaseToken.ts';
import { validateUploadedResumeFile } from './server/resume/fileValidation.ts';
import { extractTextFromResumeBuffer, ResumeParseError } from './server/resume/fileParser.ts';
import { redactResumePii } from './server/resume/piiRedactor.ts';
import { parseResumeDeterministically } from './server/resume/sectionParser.ts';
import { refineResumeWithGemini } from './server/resume/geminiExtractor.ts';
import {
  EVIDENCE_CONSTRAINTS,
  MAX_RESUME_BYTES,
  type ParsedResumePayload,
} from './src/lib/evidenceTypes.ts';
import {
  fetchCompanyJobs,
  getJobProvidersSummary,
  isAdzunaConfigured,
  lookupLiveJobById,
  searchLiveCompanies,
  searchLiveJobs,
} from './server/jobs/jobProviders.ts';
import type {
  ExperienceLevelFilter,
  JobSortOption,
  JobTypeFilter,
  ProviderScopeFilter,
} from './src/lib/jobTypes.ts';
import {
  analyzeJobSkillGaps,
  buildDeterministicRoadmapTasks,
  type EvidenceLike,
  type JobMatchSubject,
} from './src/lib/phase5Engine.ts';
import {
  generateGapCoachingWithGemini,
  tailorRoadmapTasksWithGemini,
} from './server/phase5/geminiCoach.ts';
import {
  fetchLearningResourcesForSkills,
  isYouTubeApiConfigured,
} from './server/phase5/learningResources.ts';
import {
  sanitizeApplicationInput,
  type PrivacyRuntimeSummary,
} from './src/lib/phase6Types.ts';

interface AuthenticatedRequest extends Request {
  firebaseUser?: VerifiedFirebaseToken;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_RESUME_BYTES,
    files: 1,
    fields: 5,
  },
});

async function requireVerifiedFirebaseUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Authentication required. Sign in with a verified account to access this workspace API.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({
      error: 'Missing Firebase authentication token.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }

  try {
    const decoded = await verifyFirebaseIdToken(idToken);
    if (!decoded.emailVerified) {
      res.status(403).json({
        error: 'Email verification is required before accessing EvidenceLens workspace APIs.',
        code: 'EMAIL_NOT_VERIFIED',
      });
      return;
    }
    req.firebaseUser = decoded;
    next();
  } catch (err) {
    if (err instanceof TokenVerificationError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    res.status(401).json({
      error: 'Unable to verify authentication session. Please refresh and try again.',
      code: 'AUTH_VERIFICATION_FAILED',
    });
  }
}

export function createApiRouter() {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'evidencelens-api',
      ocrSupported: false,
      maxResumeBytes: MAX_RESUME_BYTES,
      aiConfigured: Boolean(
        process.env.GEMINI_API_KEY &&
          process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY' &&
          process.env.GEMINI_API_KEY.trim().length >= 16
      ),
      adzunaConfigured: isAdzunaConfigured(),
      youtubeConfigured: isYouTubeApiConfigured(),
    });
  });

  router.post(
    '/resume/parse',
    requireVerifiedFirebaseUser,
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      upload.single('resume')(req, res, (err: unknown) => {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({
              error: 'File exceeds the 5 MB maximum size limit.',
              code: 'FILE_TOO_LARGE',
            });
            return;
          }
          res.status(400).json({
            error: `Upload failed: ${err.message}`,
            code: 'UPLOAD_ERROR',
          });
          return;
        }
        if (err) {
          res.status(400).json({
            error: 'Could not read the uploaded file.',
            code: 'UPLOAD_ERROR',
          });
          return;
        }
        next();
      });
    },
    async (req: AuthenticatedRequest, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({
          error: 'No resume file provided. Choose a PDF or DOCX file to parse.',
          code: 'MISSING_FILE',
        });
        return;
      }

      const validation = validateUploadedResumeFile({
        fileName: file.originalname,
        mimeType: file.mimetype,
        buffer: file.buffer,
      });

      if (!validation.valid || !validation.detectedType || !validation.normalizedMime) {
        const status = validation.errorCode === 'FILE_TOO_LARGE' ? 413 : 400;
        res.status(status).json({
          error: validation.errorMessage || 'Invalid resume file.',
          code: validation.errorCode || 'INVALID_FILE',
        });
        return;
      }

      try {
        const extracted = await extractTextFromResumeBuffer(file.buffer, validation.detectedType);
        const piiResult = redactResumePii(extracted.text);
        const deterministic = parseResumeDeterministically(piiResult.redactedText);

        const useAiExtraction = String(req.body?.useAiExtraction || '').toLowerCase() === 'true';
        const aiOutcome = await refineResumeWithGemini(piiResult.redactedText, useAiExtraction);

        const finalSections =
          aiOutcome.aiUsed && aiOutcome.sections ? aiOutcome.sections : deterministic.sections;
        const finalEvidenceCandidates =
          aiOutcome.aiUsed &&
          aiOutcome.evidenceCandidates &&
          aiOutcome.evidenceCandidates.length > 0
            ? aiOutcome.evidenceCandidates
            : deterministic.evidenceCandidates;

        const sectionSummary = [
          `Skills detected: ${finalSections.technicalSkills.length}`,
          `Education: ${finalSections.education.length}`,
          `Projects: ${finalSections.projects.length}`,
          `Internships: ${finalSections.internships.length}`,
          `Experience: ${finalSections.experience.length}`,
          `Certifications: ${finalSections.certifications.length}`,
          `Achievements: ${finalSections.achievements.length}`,
        ]
          .join(' · ')
          .slice(0, EVIDENCE_CONSTRAINTS.SECTION_SUMMARY_MAX);

        const payload: ParsedResumePayload = {
          fileName: path.basename(file.originalname).slice(0, EVIDENCE_CONSTRAINTS.FILE_NAME_MAX),
          mimeType: validation.normalizedMime,
          fileSizeBytes: file.buffer.length,
          pageCount: extracted.pageCount,
          characterCount: extracted.text.length,
          sections: finalSections,
          sectionSummary,
          redactedText: piiResult.redactedText.slice(
            0,
            EVIDENCE_CONSTRAINTS.EXTRACTED_TEXT_PREVIEW_MAX
          ),
          redactions: piiResult.redactions,
          totalRedactions: piiResult.totalRedactions,
          evidenceCandidates: finalEvidenceCandidates,
          aiUsed: aiOutcome.aiUsed,
          aiStatus: aiOutcome.aiStatus,
          aiModel: aiOutcome.aiModel,
          aiNotice: aiOutcome.aiNotice,
          extractionMethod: aiOutcome.aiUsed ? 'gemini_redacted' : 'deterministic',
          ocrSupported: false,
        };

        res.json(payload);
      } catch (err) {
        if (err instanceof ResumeParseError) {
          res.status(err.statusCode).json({
            error: err.message,
            code: err.code,
          });
          return;
        }
        res.status(500).json({
          error: 'An unexpected error occurred while parsing the resume.',
          code: 'PARSE_INTERNAL_ERROR',
        });
      }
    }
  );

  // Phase 4: Live Job & Company Discovery API (verified Firebase Auth required)
  const VALID_JOB_TYPES = new Set<JobTypeFilter>(['', 'full_time', 'internship', 'contract', 'part_time']);
  const VALID_EXP_LEVELS = new Set<ExperienceLevelFilter>(['', 'internship', 'entry_level', 'mid_level', 'senior']);
  const VALID_PROVIDERS = new Set<ProviderScopeFilter>(['all', 'direct_ats', 'remotive', 'arbeitnow', 'adzuna_in']);
  const VALID_SORTS = new Set<JobSortOption>(['relevance', 'newest', 'company_asc']);

  router.get('/jobs/providers', requireVerifiedFirebaseUser, (_req, res) => {
    res.json(getJobProvidersSummary());
  });

  router.get('/jobs/search', requireVerifiedFirebaseUser, async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const company = typeof req.query.company === 'string' ? req.query.company : '';
      const location = typeof req.query.location === 'string' ? req.query.location : '';
      const rawJobType = typeof req.query.jobType === 'string' ? req.query.jobType : '';
      const rawExp = typeof req.query.experienceLevel === 'string' ? req.query.experienceLevel : '';
      const rawProvider = typeof req.query.provider === 'string' ? req.query.provider : 'all';
      const rawSort = typeof req.query.sort === 'string' ? req.query.sort : 'relevance';
      const rawSkills = typeof req.query.skills === 'string' ? req.query.skills : '';
      const page = Number(req.query.page || 1);
      const pageSize = Number(req.query.pageSize || 15);
      const refresh = String(req.query.refresh || '').toLowerCase() === 'true';

      const jobType: JobTypeFilter = VALID_JOB_TYPES.has(rawJobType as JobTypeFilter)
        ? (rawJobType as JobTypeFilter)
        : '';
      const experienceLevel: ExperienceLevelFilter = VALID_EXP_LEVELS.has(
        rawExp as ExperienceLevelFilter
      )
        ? (rawExp as ExperienceLevelFilter)
        : '';
      const provider: ProviderScopeFilter = VALID_PROVIDERS.has(rawProvider as ProviderScopeFilter)
        ? (rawProvider as ProviderScopeFilter)
        : 'all';
      const sort: JobSortOption = VALID_SORTS.has(rawSort as JobSortOption)
        ? (rawSort as JobSortOption)
        : 'relevance';
      const skills = rawSkills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10);

      const data = await searchLiveJobs({
        q,
        company,
        location,
        jobType,
        experienceLevel,
        skills,
        provider,
        sort,
        page,
        pageSize,
        refresh,
      });

      res.json(data);
    } catch {
      res.status(502).json({
        error: 'Unable to fetch live jobs right now. Please retry shortly.',
        code: 'JOB_SEARCH_FAILED',
      });
    }
  });

  router.get('/companies', requireVerifiedFirebaseUser, async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const indiaOrRemoteOnly = String(req.query.indiaOrRemote || '').toLowerCase() === 'true';
      const refresh = String(req.query.refresh || '').toLowerCase() === 'true';

      const data = await searchLiveCompanies(q, indiaOrRemoteOnly, refresh);
      res.json(data);
    } catch {
      res.status(502).json({
        error: 'Unable to fetch live company directory right now. Please retry shortly.',
        code: 'COMPANY_SEARCH_FAILED',
      });
    }
  });

  router.get('/companies/:companyId/jobs', requireVerifiedFirebaseUser, async (req, res) => {
    try {
      const companyId = String(req.params.companyId || '').trim();
      if (!companyId || companyId.length > 100) {
        res.status(400).json({ error: 'Invalid company identifier.', code: 'INVALID_COMPANY' });
        return;
      }

      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const location = typeof req.query.location === 'string' ? req.query.location : '';
      const rawJobType = typeof req.query.jobType === 'string' ? req.query.jobType : '';
      const rawExp = typeof req.query.experienceLevel === 'string' ? req.query.experienceLevel : '';
      const rawSort = typeof req.query.sort === 'string' ? req.query.sort : 'relevance';
      const rawSkills = typeof req.query.skills === 'string' ? req.query.skills : '';
      const page = Number(req.query.page || 1);
      const pageSize = Number(req.query.pageSize || 20);
      const refresh = String(req.query.refresh || '').toLowerCase() === 'true';

      const data = await fetchCompanyJobs(companyId, {
        q,
        location,
        jobType: VALID_JOB_TYPES.has(rawJobType as JobTypeFilter)
          ? (rawJobType as JobTypeFilter)
          : '',
        experienceLevel: VALID_EXP_LEVELS.has(rawExp as ExperienceLevelFilter)
          ? (rawExp as ExperienceLevelFilter)
          : '',
        skills: rawSkills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 10),
        sort: VALID_SORTS.has(rawSort as JobSortOption) ? (rawSort as JobSortOption) : 'relevance',
        page,
        pageSize,
        refresh,
      });

      res.json(data);
    } catch {
      res.status(502).json({
        error: 'Unable to fetch live openings for this company right now.',
        code: 'COMPANY_JOBS_FAILED',
      });
    }
  });

  // Phase 5: Single Live Job Lookup, Evidence Gap Analysis, Roadmaps, and Learning Resources
  router.get('/jobs/:jobId', requireVerifiedFirebaseUser, async (req, res) => {
    try {
      const jobId = String(req.params.jobId || '').trim();
      if (!jobId || jobId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(jobId)) {
        res.status(400).json({ error: 'Invalid job identifier.', code: 'INVALID_JOB_ID' });
        return;
      }

      const job = await lookupLiveJobById(jobId);
      if (!job) {
        res.status(404).json({
          error:
            'This live listing was not found in the active provider feeds. It may have closed or moved.',
          code: 'JOB_NOT_FOUND',
        });
        return;
      }

      res.json({ job });
    } catch {
      res.status(502).json({
        error: 'Unable to fetch this live job listing right now.',
        code: 'JOB_LOOKUP_FAILED',
      });
    }
  });

  function sanitizeIncomingJobSubject(raw: unknown): JobMatchSubject | null {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    const id = String(obj.id || '').trim().slice(0, 128);
    const title = String(obj.title || '').trim().slice(0, 200);
    const company = String(obj.company || '').trim().slice(0, 160);
    if (!id || !title || !company) return null;
    const requiredSkills = Array.isArray(obj.requiredSkills)
      ? obj.requiredSkills
          .map((s) => String(s || '').trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 30)
      : [];
    return {
      id,
      title,
      company,
      location: String(obj.location || '').trim().slice(0, 160),
      sourceName: String(obj.sourceName || '').trim().slice(0, 120),
      retrievedAt: String(obj.retrievedAt || '').trim().slice(0, 64),
      requiredSkills,
    };
  }

  function sanitizeIncomingEvidence(raw: unknown): EvidenceLike[] {
    if (!Array.isArray(raw)) return [];
    const items: EvidenceLike[] = [];
    for (const entry of raw.slice(0, 100)) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const skill = String(obj.skill || '').trim().slice(0, 80);
      if (!skill) continue;
      const rawState = String(obj.assessmentState || 'ABSENT');
      const assessmentState =
        rawState === 'SUPPORTED' || rawState === 'CLAIMED_BUT_WEAK' ? rawState : 'ABSENT';
      const rawStatus = String(obj.confirmationStatus || 'unreviewed');
      const confirmationStatus =
        rawStatus === 'confirmed' || rawStatus === 'edited' ? rawStatus : 'unreviewed';
      items.push({
        id: String(obj.id || '').trim().slice(0, 128),
        skill,
        sourceSection: (String(obj.sourceSection || 'manual') as EvidenceLike['sourceSection']),
        projectName: String(obj.projectName || '').trim().slice(0, 120),
        description: String(obj.description || '').trim().slice(0, 400),
        evidenceText: String(obj.evidenceText || '').trim().slice(0, 600),
        evidenceUrl: String(obj.evidenceUrl || '').trim().slice(0, 500),
        assessmentState,
        confirmationStatus,
      });
    }
    return items;
  }

  router.post('/phase5/analyze-gap', requireVerifiedFirebaseUser, async (req, res) => {
    try {
      const job = sanitizeIncomingJobSubject(req.body?.job);
      if (!job) {
        res.status(400).json({
          error: 'A real job object with id, title, and company is required.',
          code: 'INVALID_JOB_PAYLOAD',
        });
        return;
      }

      const evidenceItems = sanitizeIncomingEvidence(req.body?.evidenceItems);
      const useAi = Boolean(req.body?.useAi);
      const analysis = analyzeJobSkillGaps(job, evidenceItems);
      const coaching = await generateGapCoachingWithGemini(analysis, useAi);

      res.json({
        analysis,
        ...coaching,
      });
    } catch {
      res.status(500).json({
        error: 'Unable to complete job skill gap analysis right now.',
        code: 'GAP_ANALYSIS_FAILED',
      });
    }
  });

  router.post('/phase5/generate-roadmap', requireVerifiedFirebaseUser, async (req, res) => {
    try {
      const job = sanitizeIncomingJobSubject(req.body?.job);
      if (!job) {
        res.status(400).json({
          error: 'A real job object with id, title, and company is required.',
          code: 'INVALID_JOB_PAYLOAD',
        });
        return;
      }

      const evidenceItems = sanitizeIncomingEvidence(req.body?.evidenceItems);
      const useAi = Boolean(req.body?.useAi);
      const analysis = analyzeJobSkillGaps(job, evidenceItems);
      const baseTasks = buildDeterministicRoadmapTasks(analysis);

      if (baseTasks.length === 0) {
        res.status(400).json({
          error:
            analysis.noSkillsExtracted
              ? 'No explicit technical skills were extracted from this listing to generate gap tasks.'
              : 'All skills listed for this job are already SUPPORTED in your Evidence Profile.',
          code: 'NO_GAPS_FOR_ROADMAP',
        });
        return;
      }

      const tailored = await tailorRoadmapTasksWithGemini(
        baseTasks,
        job.title,
        job.company,
        useAi
      );

      res.json({
        targetRole: `${job.title} — ${job.company}`.slice(0, 160),
        targetJobIds: [job.id.slice(0, 80)],
        tasks: tailored.tasks,
        aiUsed: tailored.aiUsed,
        aiStatus: tailored.aiStatus,
        aiModel: tailored.aiModel,
        aiNotice: tailored.aiNotice,
      });
    } catch {
      res.status(500).json({
        error: 'Unable to generate roadmap tasks right now.',
        code: 'ROADMAP_GENERATION_FAILED',
      });
    }
  });

  router.get('/learning/resources', requireVerifiedFirebaseUser, async (req, res) => {
    try {
      const rawSkills = typeof req.query.skills === 'string' ? req.query.skills : '';
      const refresh = String(req.query.refresh || '').toLowerCase() === 'true';
      const skills = rawSkills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10);

      if (skills.length === 0) {
        res.status(400).json({
          error: 'Provide at least one skill via ?skills=SkillA,SkillB to fetch resources.',
          code: 'SKILLS_REQUIRED',
        });
        return;
      }

      const result = await fetchLearningResourcesForSkills(skills, refresh);
      res.json(result);
    } catch {
      res.status(502).json({
        error: 'Unable to fetch learning resources right now.',
        code: 'LEARNING_RESOURCES_FAILED',
      });
    }
  });

  // Phase 6: Server-side Application Validation & Privacy Runtime Disclosure
  router.post('/applications/validate', requireVerifiedFirebaseUser, (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const validation = sanitizeApplicationInput({
      externalJobId: typeof body.externalJobId === 'string' ? body.externalJobId : '',
      company: typeof body.company === 'string' ? body.company : '',
      role: typeof body.role === 'string' ? body.role : '',
      applicationUrl: typeof body.applicationUrl === 'string' ? body.applicationUrl : '',
      status: typeof body.status === 'string' ? body.status : undefined,
      notes: typeof body.notes === 'string' ? body.notes : '',
      nextFollowUpDate: typeof body.nextFollowUpDate === 'string' ? body.nextFollowUpDate : '',
      appliedAt: typeof body.appliedAt === 'string' ? body.appliedAt : '',
    });

    if (!validation.valid) {
      res.status(400).json({
        valid: false,
        error: validation.error,
        fieldErrors: validation.fieldErrors,
        code: 'INVALID_APPLICATION_INPUT',
      });
      return;
    }

    res.json({
      valid: true,
      data: validation.data,
    });
  });

  router.get('/privacy/summary', requireVerifiedFirebaseUser, (_req, res) => {
    const aiConfigured = Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY' &&
        process.env.GEMINI_API_KEY.trim().length >= 16
    );
    const summary: PrivacyRuntimeSummary = {
      rawResumeStoredOnServer: false,
      firebaseStorageUsed: false,
      piiRedactionBeforeAi: true,
      aiConfigured,
      adzunaConfigured: isAdzunaConfigured(),
      youtubeConfigured: isYouTubeApiConfigured(),
      analyticsOrAdTracking: false,
      supportedControls: [
        'Live inventory of all Firestore records stored under your verified UID',
        'Default resume text retention preference (structured sections only vs. redacted preview)',
        'Default opt-in preference for optional server-side AI extraction and gap coaching',
        'Toggle for recording workspace activity log entries',
        'Granular deletion of individual data categories (Resumes, Evidence, Saved Jobs, Applications, Roadmaps, Activity)',
        'Clear all workspace career data while keeping your account active',
        'Permanent account deletion removing all user-owned Firestore records and your Firebase Auth user',
      ],
      notImplementedControls: [
        'Automated scheduled retention timers / auto-expiry jobs',
        'Downloadable ZIP/JSON archive export of account records',
        'Deleting applications or data you submitted directly on external employer websites',
      ],
    };
    res.json(summary);
  });

  router.use((_req, res) => {
    res.status(404).json({
      error: 'API endpoint not found.',
      code: 'API_NOT_FOUND',
    });
  });

  return router;
}

export function createExpressApp() {
  const app = express();

  app.disable('x-powered-by');

  // Baseline security headers (preserve iframe framing compatibility for AI Studio preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Optional strict allowlist CORS for split-origin production hosting (never wildcard)
  const allowedOrigins = new Set(
    (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => /^https?:\/\/[^*\s]+$/i.test(origin))
  );
  if (allowedOrigins.size > 0) {
    app.use('/api', (req, res, next) => {
      const origin = req.headers.origin;
      if (origin && allowedOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      }
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
    });
  }

  app.use(express.json({ limit: '1mb' }));
  app.use('/api', createApiRouter());

  // Clean JSON error handler for malformed JSON bodies or unexpected API errors (never leaks stack traces)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!err) {
      next();
      return;
    }
    const statusCandidate =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: unknown }).status)
        : 500;
    const isSyntaxError =
      err instanceof SyntaxError ||
      (typeof err === 'object' &&
        err !== null &&
        'type' in err &&
        (err as { type?: unknown }).type === 'entity.parse.failed');

    if (req.path.startsWith('/api')) {
      if (isSyntaxError || statusCandidate === 400) {
        res.status(400).json({
          error: 'Malformed JSON request body.',
          code: 'INVALID_JSON',
        });
        return;
      }
      if (statusCandidate === 413) {
        res.status(413).json({
          error: 'Request payload exceeds the maximum allowed size.',
          code: 'PAYLOAD_TOO_LARGE',
        });
        return;
      }
      res.status(500).json({
        error: 'An unexpected server error occurred.',
        code: 'INTERNAL_SERVER_ERROR',
      });
      return;
    }
    next(err);
  });

  return app;
}

async function startServer() {
  const app = createExpressApp();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`EvidenceLens server running on http://0.0.0.0:${port}`);
  });
}

if (process.env.EVIDENCELENS_TEST_NO_LISTEN !== 'true') {
  void startServer();
}

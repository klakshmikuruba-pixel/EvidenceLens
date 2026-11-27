import type { EvidenceState } from '../components/ui/EvidenceStateBadge';
import { isSafeHttpUrl, sanitizeBoundedList } from './evidenceTypes.ts';

export const ROADMAP_CONSTRAINTS = {
  TARGET_ROLE_MAX: 160,
  TARGET_JOB_IDS_MAX_ITEMS: 20,
  TARGET_JOB_ID_MAX_LEN: 80,
  TASKS_MAX_ITEMS: 30,
  TASK_ID_MAX: 80,
  TASK_TITLE_MAX: 180,
  TASK_DESC_MAX: 900,
  TASK_DELIVERABLE_MAX: 400,
  CRITERIA_MAX_ITEMS: 6,
  CRITERIA_ITEM_MAX: 240,
  SKILL_MAX: 80,
  COMPANY_MAX: 120,
  JOB_TITLE_MAX: 160,
  URL_MAX: 500,
  ID_PATTERN: /^[a-zA-Z0-9_-]{1,128}$/,
} as const;

export type RoadmapTaskStatus = 'todo' | 'in_progress' | 'completed';

export interface SkillEvidenceMatch {
  skill: string;
  state: EvidenceState;
  matchedEvidenceIds: string[];
  matchedSkills: string[];
  supportingQuotes: Array<{
    evidenceId: string;
    skill: string;
    sourceSection: string;
    projectName: string;
    evidenceText: string;
    evidenceUrl: string;
    confirmationStatus: string;
  }>;
  explanation: string;
  recommendedNextStep: string;
}

export interface JobGapAnalysisSummary {
  totalRequiredSkills: number;
  supportedCount: number;
  weakCount: number;
  absentCount: number;
  confirmedEvidenceCount: number;
  unreviewedEvidenceCount: number;
}

export interface JobGapAnalysisResult {
  jobId: string;
  jobTitle: string;
  company: string;
  location: string;
  sourceName: string;
  retrievedAt: string;
  requiredSkills: string[];
  matches: SkillEvidenceMatch[];
  summary: JobGapAnalysisSummary;
  noSkillsExtracted: boolean;
  disclaimer: string;
}

export interface RoadmapTask {
  id: string;
  skill: string;
  gapState: 'CLAIMED_BUT_WEAK' | 'ABSENT';
  title: string;
  description: string;
  deliverable: string;
  acceptanceCriteria: string[];
  estimatedHours: number;
  status: RoadmapTaskStatus;
  completedAt: string;
  linkedEvidenceId: string;
  evidenceUrl: string;
  jobId: string;
  jobTitle: string;
  company: string;
}

export interface StoredCareerRoadmap {
  id: string;
  uid: string;
  targetRole: string;
  targetJobIds: string[];
  tasks: RoadmapTask[];
  completedTaskCount: number;
  totalTaskCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OfficialLearningResource {
  id: string;
  skill: string;
  title: string;
  provider: string;
  resourceType: 'official_docs' | 'interactive_tutorial' | 'open_course' | 'reference_guide';
  url: string;
  description: string;
  free: boolean;
}

export interface YouTubeVideoResource {
  videoId: string;
  title: string;
  channelTitle: string;
  publishedAt: string;
  description: string;
  url: string;
  thumbnailUrl: string;
}

export interface SkillLearningBundle {
  skill: string;
  officialResources: OfficialLearningResource[];
  youtubeVideos: YouTubeVideoResource[];
  youtubeStatus: 'ok' | 'not_configured' | 'error';
  youtubeNotice: string;
  youtubeSearchFallbackUrl: string;
  retrievedAt: string;
}

export interface LearningResourcesResponse {
  bundles: SkillLearningBundle[];
  youtubeConfigured: boolean;
  retrievedAt: string;
}

export interface GapCoachResponse {
  analysis: JobGapAnalysisResult;
  aiUsed: boolean;
  aiStatus: 'not_requested' | 'completed' | 'unavailable' | 'error';
  aiModel: string | null;
  aiNotice: string;
  coachingSummary: string;
  priorityActions: Array<{
    skill: string;
    gapState: 'CLAIMED_BUT_WEAK' | 'ABSENT';
    whyItMatters: string;
    concreteProjectIdea: string;
  }>;
}

export interface GenerateRoadmapApiResponse {
  targetRole: string;
  targetJobIds: string[];
  tasks: RoadmapTask[];
  aiUsed: boolean;
  aiStatus: 'not_requested' | 'completed' | 'unavailable' | 'error';
  aiModel: string | null;
  aiNotice: string;
}

export interface EvidenceReassessmentResult {
  recommendedState: 'SUPPORTED' | 'CLAIMED_BUT_WEAK';
  explanation: string;
  signalsDetected: string[];
  suggestionsToStrengthen: string[];
}

export function sanitizeRoadmapTask(raw: Partial<RoadmapTask>, index: number): RoadmapTask | null {
  const skill = String(raw.skill || '')
    .trim()
    .slice(0, ROADMAP_CONSTRAINTS.SKILL_MAX);
  const title = String(raw.title || '')
    .trim()
    .slice(0, ROADMAP_CONSTRAINTS.TASK_TITLE_MAX);
  if (!skill || !title) return null;

  const rawId = String(raw.id || `task_${index + 1}`)
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, ROADMAP_CONSTRAINTS.TASK_ID_MAX);
  const id = rawId || `task_${index + 1}`;

  const gapState: 'CLAIMED_BUT_WEAK' | 'ABSENT' =
    raw.gapState === 'CLAIMED_BUT_WEAK' ? 'CLAIMED_BUT_WEAK' : 'ABSENT';

  const status: RoadmapTaskStatus =
    raw.status === 'completed' || raw.status === 'in_progress' ? raw.status : 'todo';

  const rawUrl = String(raw.evidenceUrl || '').trim();
  const safeEvidenceUrl =
    rawUrl && isSafeHttpUrl(rawUrl) ? rawUrl.slice(0, ROADMAP_CONSTRAINTS.URL_MAX) : '';

  const linkedId = String(raw.linkedEvidenceId || '').trim();
  const safeLinkedId = ROADMAP_CONSTRAINTS.ID_PATTERN.test(linkedId) ? linkedId : '';

  const estimatedHours = Math.min(
    Math.max(1, Math.round(Number(raw.estimatedHours) || 6)),
    80
  );

  return {
    id,
    skill,
    gapState,
    title,
    description: String(raw.description || '')
      .trim()
      .slice(0, ROADMAP_CONSTRAINTS.TASK_DESC_MAX),
    deliverable: String(raw.deliverable || '')
      .trim()
      .slice(0, ROADMAP_CONSTRAINTS.TASK_DELIVERABLE_MAX),
    acceptanceCriteria: sanitizeBoundedList(
      Array.isArray(raw.acceptanceCriteria) ? raw.acceptanceCriteria.map(String) : [],
      ROADMAP_CONSTRAINTS.CRITERIA_MAX_ITEMS,
      ROADMAP_CONSTRAINTS.CRITERIA_ITEM_MAX
    ),
    estimatedHours,
    status,
    completedAt: status === 'completed' ? String(raw.completedAt || '').slice(0, 64) : '',
    linkedEvidenceId: safeLinkedId,
    evidenceUrl: safeEvidenceUrl,
    jobId: String(raw.jobId || '').trim().slice(0, ROADMAP_CONSTRAINTS.TARGET_JOB_ID_MAX_LEN),
    jobTitle: String(raw.jobTitle || '').trim().slice(0, ROADMAP_CONSTRAINTS.JOB_TITLE_MAX),
    company: String(raw.company || '').trim().slice(0, ROADMAP_CONSTRAINTS.COMPANY_MAX),
  };
}

export function recomputeRoadmapCounts(tasks: RoadmapTask[]): {
  completedTaskCount: number;
  totalTaskCount: number;
} {
  const bounded = tasks.slice(0, ROADMAP_CONSTRAINTS.TASKS_MAX_ITEMS);
  const completedTaskCount = bounded.filter((t) => t.status === 'completed').length;
  return {
    completedTaskCount,
    totalTaskCount: bounded.length,
  };
}

export function sanitizeRoadmapForStorage(params: {
  uid: string;
  targetRole: string;
  targetJobIds: string[];
  tasks: Partial<RoadmapTask>[];
}):
  | {
      valid: true;
      data: Omit<StoredCareerRoadmap, 'id' | 'createdAt' | 'updatedAt'>;
    }
  | { valid: false; error: string } {
  const targetRole = params.targetRole
    .trim()
    .slice(0, ROADMAP_CONSTRAINTS.TARGET_ROLE_MAX);
  if (!targetRole) {
    return { valid: false, error: 'A target role title is required to create a roadmap.' };
  }

  const targetJobIds = sanitizeBoundedList(
    params.targetJobIds,
    ROADMAP_CONSTRAINTS.TARGET_JOB_IDS_MAX_ITEMS,
    ROADMAP_CONSTRAINTS.TARGET_JOB_ID_MAX_LEN
  );

  const sanitizedTasks: RoadmapTask[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < params.tasks.length; i += 1) {
    const clean = sanitizeRoadmapTask(params.tasks[i], i);
    if (!clean) continue;
    let uniqueId = clean.id;
    if (seenIds.has(uniqueId)) {
      uniqueId = `${clean.id.slice(0, 68)}_${i + 1}`;
    }
    seenIds.add(uniqueId);
    sanitizedTasks.push({ ...clean, id: uniqueId });
    if (sanitizedTasks.length >= ROADMAP_CONSTRAINTS.TASKS_MAX_ITEMS) break;
  }

  if (sanitizedTasks.length === 0) {
    return {
      valid: false,
      error: 'At least one gap-grounded roadmap task is required.',
    };
  }

  const { completedTaskCount, totalTaskCount } = recomputeRoadmapCounts(sanitizedTasks);

  return {
    valid: true,
    data: {
      uid: params.uid,
      targetRole,
      targetJobIds,
      tasks: sanitizedTasks,
      completedTaskCount,
      totalTaskCount,
    },
  };
}

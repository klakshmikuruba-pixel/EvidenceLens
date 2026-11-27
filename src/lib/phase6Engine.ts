import type { UserProfileRecord } from './authPolicy.ts';
import type { StoredEvidenceItem, StoredResumeRecord } from './evidenceTypes.ts';
import type { StoredSavedJob } from './jobTypes.ts';
import type { StoredCareerRoadmap } from './phase5Types.ts';
import {
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_LIST,
  IN_PROGRESS_APPLICATION_STATUSES,
  normalizeApplicationStatus,
  type ApplicationStatus,
  type StoredActivityEvent,
  type StoredJobApplication,
} from './phase6Types.ts';

export type ApplicationSortOption =
  | 'updated_desc'
  | 'updated_asc'
  | 'applied_desc'
  | 'applied_asc';

export interface DuplicateMatch {
  application: StoredJobApplication;
  reason: 'same_job_id' | 'same_company_and_role' | 'same_url';
}

export interface DashboardActivityItem {
  id: string;
  label: string;
  detail: string;
  category: 'resume' | 'evidence' | 'saved_job' | 'roadmap' | 'application' | 'account';
  timestampMs: number;
  to: string;
}

export interface RecommendedNextAction {
  title: string;
  description: string;
  ctaLabel: string;
  to: string;
  secondaryCtaLabel?: string;
  secondaryTo?: string;
}

export interface DashboardMetrics {
  totalSavedJobs: number;
  activeRoadmapTasks: number;
  completedRoadmapTasks: number;
  totalRoadmapTasks: number;
  totalRoadmaps: number;
  applicationsInProgress: number;
  totalApplications: number;
  applicationsByStatus: Record<ApplicationStatus, number>;
  upcomingFollowUps: StoredJobApplication[];
  evidenceSummary: {
    supported: number;
    weak: number;
    absent: number;
    unreviewed: number;
    total: number;
  };
}

export function getTimestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof value === 'object') {
    if ('toMillis' in value && typeof (value as { toMillis: unknown }).toMillis === 'function') {
      return (value as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in value && typeof (value as { seconds: unknown }).seconds === 'number') {
      return (value as { seconds: number }).seconds * 1000;
    }
  }
  return 0;
}

function normalizeComparisonText(value: string | undefined | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normalizeUrlForComparison(value: string | undefined | null): string {
  const trimmed = String(value || '').trim().toLowerCase();
  if (!trimmed) return '';
  return trimmed.replace(/\/+$/, '');
}

/**
 * Checks whether an application candidate duplicates an already recorded application.
 * Used to warn users before saving duplicates while still allowing an explicit override.
 */
export function findDuplicateApplications(
  existing: readonly StoredJobApplication[],
  candidate: {
    externalJobId?: string;
    company: string;
    role: string;
    applicationUrl?: string;
  },
  excludeApplicationId?: string
): DuplicateMatch[] {
  const candidateJobId = normalizeComparisonText(candidate.externalJobId);
  const candidateCompany = normalizeComparisonText(candidate.company);
  const candidateRole = normalizeComparisonText(candidate.role);
  const candidateUrl = normalizeUrlForComparison(candidate.applicationUrl);

  const matches: DuplicateMatch[] = [];

  for (const app of existing) {
    if (excludeApplicationId && app.id === excludeApplicationId) continue;

    const appJobId = normalizeComparisonText(app.externalJobId);
    if (candidateJobId && appJobId && candidateJobId === appJobId) {
      matches.push({ application: app, reason: 'same_job_id' });
      continue;
    }

    const appUrl = normalizeUrlForComparison(app.applicationUrl);
    if (candidateUrl && appUrl && candidateUrl === appUrl) {
      matches.push({ application: app, reason: 'same_url' });
      continue;
    }

    const appCompany = normalizeComparisonText(app.company);
    const appRole = normalizeComparisonText(app.role);
    if (candidateCompany && candidateRole && candidateCompany === appCompany && candidateRole === appRole) {
      matches.push({ application: app, reason: 'same_company_and_role' });
    }
  }

  return matches;
}

/**
 * Finds all tracked applications associated with a Saved Job snapshot.
 */
export function findApplicationsForSavedJob(
  savedJob: Pick<StoredSavedJob, 'id' | 'externalJobId' | 'company' | 'title' | 'applicationUrl'>,
  applications: readonly StoredJobApplication[]
): StoredJobApplication[] {
  const savedDocId = normalizeComparisonText(savedJob.id);
  const savedExternalId = normalizeComparisonText(savedJob.externalJobId);
  const savedCompany = normalizeComparisonText(savedJob.company);
  const savedTitle = normalizeComparisonText(savedJob.title);
  const savedUrl = normalizeUrlForComparison(savedJob.applicationUrl);

  return applications.filter((app) => {
    const appJobId = normalizeComparisonText(app.externalJobId);
    if (appJobId && (appJobId === savedDocId || (savedExternalId && appJobId === savedExternalId))) {
      return true;
    }
    const appUrl = normalizeUrlForComparison(app.applicationUrl);
    if (savedUrl && appUrl && savedUrl === appUrl) {
      return true;
    }
    const appCompany = normalizeComparisonText(app.company);
    const appRole = normalizeComparisonText(app.role);
    return Boolean(savedCompany && savedTitle && appCompany === savedCompany && appRole === savedTitle);
  });
}

function getAppliedDateSortValue(app: StoredJobApplication): number {
  if (app.appliedAt) {
    const parsed = Date.parse(`${app.appliedAt}T00:00:00Z`);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return getTimestampMs(app.createdAt);
}

export function filterAndSortApplications(
  applications: readonly StoredJobApplication[],
  options: {
    statusFilter: 'all' | ApplicationStatus;
    searchQuery: string;
    sortBy: ApplicationSortOption;
  }
): StoredJobApplication[] {
  const needle = normalizeComparisonText(options.searchQuery);

  const filtered = applications.filter((app) => {
    const normalizedStatus = normalizeApplicationStatus(app.status);
    if (options.statusFilter !== 'all' && normalizedStatus !== options.statusFilter) {
      return false;
    }
    if (!needle) return true;
    const company = normalizeComparisonText(app.company);
    const role = normalizeComparisonText(app.role);
    const notes = normalizeComparisonText(app.notes);
    return company.includes(needle) || role.includes(needle) || notes.includes(needle);
  });

  return [...filtered].sort((a, b) => {
    switch (options.sortBy) {
      case 'applied_desc':
        return getAppliedDateSortValue(b) - getAppliedDateSortValue(a);
      case 'applied_asc':
        return getAppliedDateSortValue(a) - getAppliedDateSortValue(b);
      case 'updated_asc':
        return getTimestampMs(a.updatedAt) - getTimestampMs(b.updatedAt);
      case 'updated_desc':
      default:
        return getTimestampMs(b.updatedAt) - getTimestampMs(a.updatedAt);
    }
  });
}

export function computeDashboardMetrics(input: {
  evidenceItems: readonly StoredEvidenceItem[];
  savedJobs: readonly StoredSavedJob[];
  roadmaps: readonly StoredCareerRoadmap[];
  applications: readonly StoredJobApplication[];
}): DashboardMetrics {
  let completedRoadmapTasks = 0;
  let activeRoadmapTasks = 0;
  let totalRoadmapTasks = 0;

  for (const roadmap of input.roadmaps) {
    if (Array.isArray(roadmap.tasks) && roadmap.tasks.length > 0) {
      for (const task of roadmap.tasks) {
        totalRoadmapTasks += 1;
        if (task.status === 'completed') {
          completedRoadmapTasks += 1;
        } else {
          activeRoadmapTasks += 1;
        }
      }
    } else {
      const total = Math.max(0, roadmap.totalTaskCount || 0);
      const completed = Math.min(total, Math.max(0, roadmap.completedTaskCount || 0));
      totalRoadmapTasks += total;
      completedRoadmapTasks += completed;
      activeRoadmapTasks += Math.max(0, total - completed);
    }
  }

  const applicationsByStatus = APPLICATION_STATUS_LIST.reduce<Record<ApplicationStatus, number>>(
    (acc, status) => {
      acc[status] = 0;
      return acc;
    },
    {} as Record<ApplicationStatus, number>
  );

  let applicationsInProgress = 0;
  for (const app of input.applications) {
    const status = normalizeApplicationStatus(app.status);
    applicationsByStatus[status] = (applicationsByStatus[status] || 0) + 1;
    if (IN_PROGRESS_APPLICATION_STATUSES.has(status)) {
      applicationsInProgress += 1;
    }
  }

  const upcomingFollowUps = input.applications
    .filter((app) => {
      const status = normalizeApplicationStatus(app.status);
      return Boolean(app.nextFollowUpDate) && IN_PROGRESS_APPLICATION_STATUSES.has(status);
    })
    .sort((a, b) => a.nextFollowUpDate.localeCompare(b.nextFollowUpDate));

  let supported = 0;
  let weak = 0;
  let absent = 0;
  let unreviewed = 0;
  for (const item of input.evidenceItems) {
    if (item.assessmentState === 'SUPPORTED') supported += 1;
    else if (item.assessmentState === 'CLAIMED_BUT_WEAK') weak += 1;
    else if (item.assessmentState === 'ABSENT') absent += 1;
    if (item.confirmationStatus === 'unreviewed') unreviewed += 1;
  }

  return {
    totalSavedJobs: input.savedJobs.length,
    activeRoadmapTasks,
    completedRoadmapTasks,
    totalRoadmapTasks,
    totalRoadmaps: input.roadmaps.length,
    applicationsInProgress,
    totalApplications: input.applications.length,
    applicationsByStatus,
    upcomingFollowUps,
    evidenceSummary: {
      supported,
      weak,
      absent,
      unreviewed,
      total: input.evidenceItems.length,
    },
  };
}

export function buildRecentActivityFeed(input: {
  resumes: readonly StoredResumeRecord[];
  evidenceItems: readonly StoredEvidenceItem[];
  savedJobs: readonly StoredSavedJob[];
  roadmaps: readonly StoredCareerRoadmap[];
  applications: readonly StoredJobApplication[];
  activityEvents: readonly StoredActivityEvent[];
  limit?: number;
}): DashboardActivityItem[] {
  const maxItems = input.limit ?? 8;
  const items: DashboardActivityItem[] = [];

  for (const event of input.activityEvents) {
    const ts = getTimestampMs(event.timestamp);
    items.push({
      id: `act_${event.id}`,
      label: event.action,
      detail: event.relatedEntity || 'Workspace activity',
      category: event.action.toLowerCase().includes('application')
        ? 'application'
        : event.action.toLowerCase().includes('privacy') || event.action.toLowerCase().includes('deleted')
          ? 'account'
          : 'application',
      timestampMs: ts,
      to: event.action.toLowerCase().includes('application')
        ? '/applications'
        : event.action.toLowerCase().includes('privacy')
          ? '/settings/privacy'
          : '/dashboard',
    });
  }

  for (const resume of input.resumes) {
    items.push({
      id: `res_${resume.id}`,
      label: 'Resume parsed and saved',
      detail: `${resume.fileName} (${resume.extractedSkills?.length || 0} skills detected)`,
      category: 'resume',
      timestampMs: getTimestampMs(resume.createdAt),
      to: '/resume-upload',
    });
  }

  for (const ev of input.evidenceItems.slice(0, 6)) {
    items.push({
      id: `ev_${ev.id}`,
      label: `Evidence ${ev.confirmationStatus === 'confirmed' ? 'confirmed' : 'updated'}: ${ev.skill}`,
      detail: `${ev.assessmentState}${ev.projectName ? ` · ${ev.projectName}` : ''}`,
      category: 'evidence',
      timestampMs: getTimestampMs(ev.updatedAt) || getTimestampMs(ev.createdAt),
      to: '/evidence-profile',
    });
  }

  for (const job of input.savedJobs.slice(0, 6)) {
    items.push({
      id: `sj_${job.id}`,
      label: `Saved job: ${job.title}`,
      detail: `${job.company}${job.location ? ` · ${job.location}` : ''}`,
      category: 'saved_job',
      timestampMs: getTimestampMs(job.savedAt),
      to: `/jobs/${encodeURIComponent(job.id)}`,
    });
  }

  for (const roadmap of input.roadmaps.slice(0, 6)) {
    items.push({
      id: `rm_${roadmap.id}`,
      label: `Career roadmap: ${roadmap.targetRole}`,
      detail: `${roadmap.completedTaskCount} of ${roadmap.totalTaskCount} tasks completed`,
      category: 'roadmap',
      timestampMs: getTimestampMs(roadmap.updatedAt) || getTimestampMs(roadmap.createdAt),
      to: '/roadmap',
    });
  }

  // Only add application record entries if not already duplicated by a recent activity event with identical label/detail
  const existingEventKeys = new Set(
    input.activityEvents.map((e) => normalizeComparisonText(`${e.action} ${e.relatedEntity}`))
  );

  for (const app of input.applications.slice(0, 6)) {
    const statusLabel = APPLICATION_STATUS_LABELS[normalizeApplicationStatus(app.status)];
    const detail = `${app.role} at ${app.company} (${statusLabel})`;
    const syntheticKey = normalizeComparisonText(`Application tracked ${detail}`);
    if (existingEventKeys.has(syntheticKey)) continue;
    items.push({
      id: `app_${app.id}`,
      label: `Application (${statusLabel}): ${app.role}`,
      detail: app.company,
      category: 'application',
      timestampMs: getTimestampMs(app.updatedAt) || getTimestampMs(app.createdAt),
      to: `/applications/${encodeURIComponent(app.id)}`,
    });
  }

  return items
    .sort((a, b) => b.timestampMs - a.timestampMs)
    .slice(0, maxItems);
}

export function computeRecommendedNextAction(input: {
  profile: UserProfileRecord | null;
  resumes: readonly StoredResumeRecord[];
  evidenceItems: readonly StoredEvidenceItem[];
  savedJobs: readonly StoredSavedJob[];
  roadmaps: readonly StoredCareerRoadmap[];
  applications: readonly StoredJobApplication[];
}): RecommendedNextAction {
  const { profile, resumes, evidenceItems, savedJobs, roadmaps, applications } = input;
  const metrics = computeDashboardMetrics({
    evidenceItems,
    savedJobs,
    roadmaps,
    applications,
  });

  if (profile && !profile.onboardingCompleted && !profile.targetRole) {
    return {
      title: 'Complete Career Setup',
      description:
        'Set your target engineering role, preferred cities, and work mode so job searches and roadmaps match your goals.',
      ctaLabel: 'Start Career Setup',
      to: '/onboarding',
      secondaryCtaLabel: 'Upload Resume',
      secondaryTo: '/resume-upload',
    };
  }

  if (resumes.length === 0 && evidenceItems.length === 0) {
    return {
      title: 'Upload your resume to build your Evidence Profile',
      description:
        'Extract real skills, projects, and internships from a PDF or DOCX resume (with PII redaction) so job gaps reflect your actual evidence.',
      ctaLabel: 'Upload Resume',
      to: '/resume-upload',
      secondaryCtaLabel: 'Add Evidence Manually',
      secondaryTo: '/evidence-profile',
    };
  }

  if (metrics.evidenceSummary.unreviewed > 0) {
    return {
      title: `Review ${metrics.evidenceSummary.unreviewed} unreviewed evidence item${metrics.evidenceSummary.unreviewed === 1 ? '' : 's'}`,
      description:
        'Confirm or edit extracted resume claims before running job gap analysis so your Evidence Profile stays accurate.',
      ctaLabel: 'Open Evidence Profile',
      to: '/evidence-profile',
    };
  }

  if (savedJobs.length === 0) {
    return {
      title: 'Search live openings and save target roles',
      description:
        'Explore verified company boards and public job APIs, then save roles you want to analyze for skill gaps and track applications.',
      ctaLabel: 'Find Live Jobs',
      to: '/jobs',
      secondaryCtaLabel: 'Browse Companies',
      secondaryTo: '/companies',
    };
  }

  if (roadmaps.length === 0) {
    const firstSaved = savedJobs[0];
    return {
      title: `Analyze skill gaps for ${firstSaved.title}`,
      description: `Compare your Evidence Profile against ${firstSaved.company}'s real listing requirements and create a project-backed Career Roadmap.`,
      ctaLabel: 'Analyze Skill Gaps',
      to: `/jobs/${encodeURIComponent(firstSaved.id)}/gaps`,
      secondaryCtaLabel: 'View Saved Jobs',
      secondaryTo: '/saved-jobs',
    };
  }

  if (metrics.activeRoadmapTasks > 0) {
    return {
      title: `Continue your active roadmap (${metrics.activeRoadmapTasks} task${metrics.activeRoadmapTasks === 1 ? '' : 's'} remaining)`,
      description:
        'Complete a practical deliverable and submit proof to upgrade ABSENT or CLAIMED_BUT_WEAK skills to SUPPORTED.',
      ctaLabel: 'Open Career Roadmap',
      to: '/roadmap',
      secondaryCtaLabel: 'Submit New Evidence',
      secondaryTo: '/evidence-submit',
    };
  }

  const untrackedSaved = savedJobs.find(
    (job) => findApplicationsForSavedJob(job, applications).length === 0
  );
  if (untrackedSaved) {
    return {
      title: `Track your application for ${untrackedSaved.title}`,
      description: `You saved ${untrackedSaved.title} at ${untrackedSaved.company} and have not recorded an application for it yet.`,
      ctaLabel: 'Review Saved Jobs',
      to: '/saved-jobs',
      secondaryCtaLabel: 'Open Application Tracker',
      secondaryTo: '/applications',
    };
  }

  if (metrics.upcomingFollowUps.length > 0) {
    const nextFollowUp = metrics.upcomingFollowUps[0];
    return {
      title: `Follow up with ${nextFollowUp.company} (${nextFollowUp.nextFollowUpDate})`,
      description: `You set a follow-up reminder for ${nextFollowUp.role} at ${nextFollowUp.company}. Review your notes and update the status.`,
      ctaLabel: 'View Application',
      to: `/applications/${encodeURIComponent(nextFollowUp.id)}`,
      secondaryCtaLabel: 'All Applications',
      secondaryTo: '/applications',
    };
  }

  return {
    title: 'Explore new live openings or update application statuses',
    description:
      'Your saved jobs and roadmap tasks are up to date. Keep your application tracker current or search for new opportunities.',
    ctaLabel: 'Find Live Jobs',
    to: '/jobs',
    secondaryCtaLabel: 'Open Application Tracker',
    secondaryTo: '/applications',
  };
}

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bookmark,
  Briefcase,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Compass,
  FileText,
  Loader2,
  Shield,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { LinkButton } from '../../components/ui/Button';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import {
  subscribeToUserEvidence,
  subscribeToUserResumes,
} from '../../lib/evidenceStore';
import { subscribeToSavedJobs } from '../../lib/savedJobsStore';
import { subscribeToCareerRoadmaps } from '../../lib/roadmapStore';
import {
  subscribeToActivityEvents,
  subscribeToApplications,
} from '../../lib/applicationsStore';
import {
  buildRecentActivityFeed,
  computeDashboardMetrics,
  computeRecommendedNextAction,
} from '../../lib/phase6Engine';
import {
  APPLICATION_STATUS_BADGE_CLASSES,
  APPLICATION_STATUS_LABELS,
  normalizeApplicationStatus,
  type StoredActivityEvent,
  type StoredJobApplication,
} from '../../lib/phase6Types';
import type { StoredEvidenceItem, StoredResumeRecord } from '../../lib/evidenceTypes';
import type { StoredSavedJob } from '../../lib/jobTypes';
import type { StoredCareerRoadmap } from '../../lib/phase5Types';

function formatActivityTime(tsMs: number): string {
  if (!tsMs) return 'Recently';
  return new Date(tsMs).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function DashboardPage() {
  const { user, profile, profileLoading, profileError } = useAuth();
  const [resumes, setResumes] = useState<StoredResumeRecord[]>([]);
  const [evidenceItems, setEvidenceItems] = useState<StoredEvidenceItem[]>([]);
  const [savedJobs, setSavedJobs] = useState<StoredSavedJob[]>([]);
  const [roadmaps, setRoadmaps] = useState<StoredCareerRoadmap[]>([]);
  const [applications, setApplications] = useState<StoredJobApplication[]>([]);
  const [activityEvents, setActivityEvents] = useState<StoredActivityEvent[]>([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    setWorkspaceLoading(true);
    setWorkspaceError(null);

    const ready = {
      resumes: false,
      evidence: false,
      savedJobs: false,
      roadmaps: false,
      applications: false,
      activity: false,
    };

    const checkDone = () => {
      if (
        ready.resumes &&
        ready.evidence &&
        ready.savedJobs &&
        ready.roadmaps &&
        ready.applications &&
        ready.activity
      ) {
        setWorkspaceLoading(false);
      }
    };

    const handleSubError = (key: keyof typeof ready) => (err: Error) => {
      setWorkspaceError((prev) => prev || err.message);
      ready[key] = true;
      checkDone();
    };

    const unsubResumes = subscribeToUserResumes(
      user.uid,
      (records) => {
        setResumes(records);
        ready.resumes = true;
        checkDone();
      },
      handleSubError('resumes')
    );

    const unsubEvidence = subscribeToUserEvidence(
      user.uid,
      (records) => {
        setEvidenceItems(records);
        ready.evidence = true;
        checkDone();
      },
      handleSubError('evidence')
    );

    const unsubSavedJobs = subscribeToSavedJobs(
      user.uid,
      (records) => {
        setSavedJobs(records);
        ready.savedJobs = true;
        checkDone();
      },
      handleSubError('savedJobs')
    );

    const unsubRoadmaps = subscribeToCareerRoadmaps(
      user.uid,
      (records) => {
        setRoadmaps(records);
        ready.roadmaps = true;
        checkDone();
      },
      handleSubError('roadmaps')
    );

    const unsubApplications = subscribeToApplications(
      user.uid,
      (records) => {
        setApplications(records);
        ready.applications = true;
        checkDone();
      },
      handleSubError('applications')
    );

    const unsubActivity = subscribeToActivityEvents(
      user.uid,
      (records) => {
        setActivityEvents(records);
        ready.activity = true;
        checkDone();
      },
      handleSubError('activity')
    );

    return () => {
      unsubResumes();
      unsubEvidence();
      unsubSavedJobs();
      unsubRoadmaps();
      unsubApplications();
      unsubActivity();
    };
  }, [user?.uid]);

  const metrics = useMemo(
    () =>
      computeDashboardMetrics({
        evidenceItems,
        savedJobs,
        roadmaps,
        applications,
      }),
    [evidenceItems, savedJobs, roadmaps, applications]
  );

  const recentActivity = useMemo(
    () =>
      buildRecentActivityFeed({
        resumes,
        evidenceItems,
        savedJobs,
        roadmaps,
        applications,
        activityEvents,
        limit: 8,
      }),
    [resumes, evidenceItems, savedJobs, roadmaps, applications, activityEvents]
  );

  const recommendedNext = useMemo(
    () =>
      computeRecommendedNextAction({
        profile,
        resumes,
        evidenceItems,
        savedJobs,
        roadmaps,
        applications,
      }),
    [profile, resumes, evidenceItems, savedJobs, roadmaps, applications]
  );

  if (profileLoading) {
    return (
      <div className="flex items-center gap-3 py-12 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
        <span>Loading your workspace from Firestore...</span>
      </div>
    );
  }

  const displayName = profile?.displayName || user?.displayName || 'there';
  const latestResume = resumes[0] ?? null;
  const isWorkspaceEmpty =
    !workspaceLoading &&
    resumes.length === 0 &&
    evidenceItems.length === 0 &&
    savedJobs.length === 0 &&
    roadmaps.length === 0 &&
    applications.length === 0;

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-blue-700">Career Dashboard</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Welcome, {displayName}
          </h1>
          <p className="text-sm text-slate-600">
            {profile?.targetRole
              ? `Target role: ${profile.targetRole}`
              : 'Live career metrics from your private Firestore records. Zero fabricated statistics.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <LinkButton to="/jobs" variant="primary" size="md">
            <Briefcase className="h-4 w-4" aria-hidden="true" />
            <span>Find Live Jobs</span>
          </LinkButton>
          <LinkButton to="/applications" variant="secondary" size="md">
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            <span>Applications</span>
          </LinkButton>
          <LinkButton to="/resume-upload" variant="secondary" size="md">
            {latestResume ? 'Manage Resume' : 'Upload Resume'}
          </LinkButton>
        </div>
      </header>

      {profileError && (
        <NoticeBanner variant="error" title="Could not read Firestore profile">
          {profileError}
        </NoticeBanner>
      )}

      {workspaceError && (
        <NoticeBanner variant="error" title="Could not read some workspace records">
          {workspaceError}
        </NoticeBanner>
      )}

      {/* Primary Real-Data KPI Row */}
      <section aria-label="Workspace key metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          to="/saved-jobs"
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-1.5 hover:border-blue-300 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Saved Jobs</span>
            <Bookmark className="h-4 w-4 text-blue-700" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-slate-950">
            {workspaceLoading ? '—' : metrics.totalSavedJobs}
          </p>
          <p className="text-xs text-slate-600">
            {metrics.totalSavedJobs === 0
              ? 'Save real openings to target'
              : 'Bookmarked real listings'}
          </p>
        </Link>

        <Link
          to="/roadmap"
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-1.5 hover:border-blue-300 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Active Roadmap Tasks</span>
            <Compass className="h-4 w-4 text-blue-700" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-slate-950">
            {workspaceLoading ? '—' : metrics.activeRoadmapTasks}
          </p>
          <p className="text-xs text-slate-600">
            {metrics.totalRoadmaps === 0
              ? 'No roadmaps created yet'
              : `Across ${metrics.totalRoadmaps} roadmap${metrics.totalRoadmaps === 1 ? '' : 's'}`}
          </p>
        </Link>

        <Link
          to="/roadmap"
          className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-5 space-y-1.5 hover:border-emerald-300 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-emerald-800">
            <span>Completed Roadmap Tasks</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-slate-950">
            {workspaceLoading ? '—' : metrics.completedRoadmapTasks}
          </p>
          <p className="text-xs text-slate-600">
            {metrics.totalRoadmapTasks > 0
              ? `Out of ${metrics.totalRoadmapTasks} total task${metrics.totalRoadmapTasks === 1 ? '' : 's'}`
              : 'Create a roadmap from job gaps'}
          </p>
        </Link>

        <Link
          to="/applications"
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-1.5 hover:border-blue-300 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Applications in Progress</span>
            <ClipboardList className="h-4 w-4 text-blue-700" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-slate-950">
            {workspaceLoading ? '—' : metrics.applicationsInProgress}
          </p>
          <p className="text-xs text-slate-600">
            {metrics.totalApplications === 0
              ? 'No applications logged yet'
              : `${metrics.totalApplications} total recorded`}
          </p>
        </Link>
      </section>

      {/* Recommended Next Action */}
      <section
        aria-label="Recommended next action"
        className="rounded-xl border border-blue-200 bg-blue-50/50 p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">
            Recommended Next Action
          </p>
          <h2 className="text-lg font-bold text-slate-950">{recommendedNext.title}</h2>
          <p className="text-sm text-slate-700 leading-relaxed">{recommendedNext.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <LinkButton to={recommendedNext.to} variant="primary" size="md">
            <span>{recommendedNext.ctaLabel}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </LinkButton>
          {recommendedNext.secondaryCtaLabel && recommendedNext.secondaryTo && (
            <LinkButton to={recommendedNext.secondaryTo} variant="secondary" size="md">
              {recommendedNext.secondaryCtaLabel}
            </LinkButton>
          )}
        </div>
      </section>

      {/* Empty Workspace Onboarding Hint */}
      {isWorkspaceEmpty && (
        <NoticeBanner variant="info" title="Your workspace is ready">
          You have not added any resumes, evidence items, saved jobs, roadmaps, or applications yet.
          Every count on this dashboard updates automatically in real time as you build your career
          evidence.
        </NoticeBanner>
      )}

      {/* Resume & Evidence Profile Snapshot */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-slate-950">
              Your Resume &amp; Evidence Profile
            </h2>
            <p className="text-xs text-slate-600">
              Live counts from your private Firestore records. Zero fabricated employability scores.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <LinkButton to="/resume-upload" variant="secondary" size="sm">
              {latestResume ? 'Replace / View Resume' : 'Upload Resume'}
            </LinkButton>
            <LinkButton to="/evidence-profile" variant="primary" size="sm">
              Open Evidence Profile
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </LinkButton>
          </div>
        </div>

        {workspaceLoading ? (
          <div className="flex items-center gap-2.5 py-4 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
            <span>Loading resume and evidence records...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1">
              <p className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Stored Resume
              </p>
              <p className="text-sm font-semibold text-slate-950 truncate">
                {latestResume ? latestResume.fileName : 'None saved yet'}
              </p>
              <p className="text-xs text-slate-500">
                {latestResume
                  ? `${latestResume.extractedSkills.length} extracted skill(s)`
                  : 'Upload PDF or DOCX'}
              </p>
            </div>

            <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 space-y-1">
              <p className="font-mono text-[11px] font-medium text-emerald-800">SUPPORTED</p>
              <p className="text-xl font-bold text-slate-950">{metrics.evidenceSummary.supported}</p>
              <p className="text-xs text-slate-600">Demonstrated in evidence</p>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-4 space-y-1">
              <p className="font-mono text-[11px] font-medium text-amber-800">CLAIMED_BUT_WEAK</p>
              <p className="text-xl font-bold text-slate-950">{metrics.evidenceSummary.weak}</p>
              <p className="text-xs text-slate-600">Mentioned, thin specifics</p>
            </div>

            <div className="rounded-lg border border-red-200 bg-red-50/40 p-4 space-y-1">
              <p className="font-mono text-[11px] font-medium text-red-800">ABSENT</p>
              <p className="text-xl font-bold text-slate-950">{metrics.evidenceSummary.absent}</p>
              <p className="text-xs text-slate-600">
                {metrics.evidenceSummary.unreviewed > 0
                  ? `${metrics.evidenceSummary.unreviewed} item(s) need review`
                  : 'Not in supplied evidence'}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Two-column: Recent User Activity + Upcoming Application Follow-Ups / Account Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Recent User Activity */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-950">Recent Activity</h2>
              <p className="text-xs text-slate-600">
                Chronological feed from your actual Firestore records.
              </p>
            </div>
            <Link to="/applications" className="text-xs font-medium text-blue-700 hover:underline">
              Track Applications
            </Link>
          </div>

          {workspaceLoading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
              <span>Loading recent activity...</span>
            </div>
          ) : recentActivity.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 text-xs text-slate-600 space-y-2">
              <p className="font-medium text-slate-900">No recent activity yet</p>
              <p>
                Upload a resume, save a live job, create a roadmap, or record an application to see
                your real activity timeline here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentActivity.map((item) => (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                  <Link
                    to={item.to}
                    className="group flex items-start justify-between gap-3 hover:text-blue-700"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-medium text-slate-900 group-hover:text-blue-700 truncate">
                        {item.label}
                      </p>
                      <p className="text-xs text-slate-600 truncate">{item.detail}</p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 shrink-0 mt-0.5">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      <span>{formatActivityTime(item.timestampMs)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Upcoming Follow-ups & Workspace Shortcuts */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-950">
                  Application Follow-Ups
                </h2>
                <p className="text-xs text-slate-600">
                  In-progress applications with a scheduled follow-up date.
                </p>
              </div>
              <Link
                to="/applications"
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                All ({metrics.totalApplications})
              </Link>
            </div>

            {workspaceLoading ? (
              <div className="flex items-center gap-2 py-4 text-sm text-slate-600">
                <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
                <span>Checking application follow-ups...</span>
              </div>
            ) : metrics.upcomingFollowUps.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                No follow-up dates scheduled on active applications. Add a follow-up date inside{' '}
                <Link to="/applications" className="font-medium text-blue-700 underline">
                  Application Tracker
                </Link>{' '}
                to see reminders here.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {metrics.upcomingFollowUps.slice(0, 4).map((app) => {
                  const st = normalizeApplicationStatus(app.status);
                  return (
                    <li key={app.id} className="py-2.5 first:pt-0 last:pb-0">
                      <Link
                        to={`/applications/${encodeURIComponent(app.id)}`}
                        className="flex items-center justify-between gap-3 group"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 group-hover:text-blue-700 truncate">
                            {app.role}
                          </p>
                          <p className="text-xs text-slate-600 truncate">{app.company}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`rounded border px-2 py-0.5 text-[11px] font-medium ${APPLICATION_STATUS_BADGE_CLASSES[st]}`}
                          >
                            {APPLICATION_STATUS_LABELS[st]}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800">
                            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{app.nextFollowUpDate}</span>
                          </span>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Account & Privacy Footer Card */}
          <div className="border-t border-slate-100 pt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                <span>Verified Account &amp; Data Controls</span>
              </p>
              <p className="text-xs text-slate-600">
                {profile?.email || user?.email} · Preferred locations:{' '}
                {profile?.preferredLocations?.length
                  ? profile.preferredLocations.join(', ')
                  : 'Not set'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <LinkButton to="/profile" variant="secondary" size="sm">
                Edit Profile
              </LinkButton>
              <LinkButton to="/settings/privacy" variant="secondary" size="sm">
                Privacy &amp; Data
              </LinkButton>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

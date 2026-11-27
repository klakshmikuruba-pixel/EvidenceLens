import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Building2,
  Calendar,
  ClipboardList,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Target,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useResolvedJob } from '../../hooks/useResolvedJob';
import { Button, LinkButton } from '../../components/ui/Button';
import { EvidenceStateBadge } from '../../components/ui/EvidenceStateBadge';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { subscribeToUserEvidence } from '../../lib/evidenceStore';
import { isSafeHttpUrl, type StoredEvidenceItem } from '../../lib/evidenceTypes';
import {
  EXPERIENCE_LEVEL_LABELS,
  JOB_TYPE_LABELS,
  formatTimestampReadable,
  isListingStale,
  type StoredSavedJob,
} from '../../lib/jobTypes';
import {
  removeSavedJobFromFirestore,
  saveJobToFirestore,
  subscribeToSavedJobs,
} from '../../lib/savedJobsStore';
import { analyzeJobSkillGaps } from '../../lib/phase5Engine';
import { subscribeToApplications } from '../../lib/applicationsStore';
import { findApplicationsForSavedJob } from '../../lib/phase6Engine';
import {
  APPLICATION_STATUS_LABELS,
  normalizeApplicationStatus,
  type ApplicationPrefillState,
  type StoredJobApplication,
} from '../../lib/phase6Types';

export function JobDetailsPage() {
  const { jobId = '' } = useParams<{ jobId: string }>();
  const { user } = useAuth();
  const { job, sourceOrigin, loading, error } = useResolvedJob(jobId);

  const [evidenceItems, setEvidenceItems] = useState<StoredEvidenceItem[]>([]);
  const [savedJobs, setSavedJobs] = useState<StoredSavedJob[]>([]);
  const [applications, setApplications] = useState<StoredJobApplication[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    const unsubEv = subscribeToUserEvidence(
      user.uid,
      (items) => setEvidenceItems(items),
      () => {}
    );
    const unsubSaved = subscribeToSavedJobs(
      user.uid,
      (items) => setSavedJobs(items),
      () => {}
    );
    const unsubApps = subscribeToApplications(
      user.uid,
      (items) => setApplications(items),
      () => {}
    );
    return () => {
      unsubEv();
      unsubSaved();
      unsubApps();
    };
  }, [user?.uid]);

  const isSaved = useMemo(
    () => Boolean(job && savedJobs.some((s) => s.id === job.id)),
    [job, savedJobs]
  );

  const linkedApplication = useMemo(() => {
    if (!job) return null;
    const matches = findApplicationsForSavedJob(
      {
        id: job.id,
        externalJobId: job.externalJobId,
        company: job.company,
        title: job.title,
        applicationUrl: job.applicationUrl,
      },
      applications
    );
    return matches[0] ?? null;
  }, [job, applications]);

  const gapAnalysis = useMemo(() => {
    if (!job) return null;
    return analyzeJobSkillGaps(job, evidenceItems);
  }, [job, evidenceItems]);

  async function handleToggleSave() {
    if (!user || !job) return;
    setSaving(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      if (isSaved) {
        await removeSavedJobFromFirestore(user.uid, job.id);
        setSaveMessage(`Removed "${job.title}" from Saved Jobs.`);
      } else {
        await saveJobToFirestore(user.uid, job);
        setSaveMessage(`Saved "${job.title}" to your Saved Jobs.`);
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to update Saved Jobs.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
        <span>Loading real job listing details...</span>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="space-y-4">
        <Link
          to="/jobs"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Live Jobs</span>
        </Link>
        <NoticeBanner variant="error" title="Job listing not available">
          {error || 'This live job listing could not be found in connected feeds or your Saved Jobs.'}
        </NoticeBanner>
        <div className="flex flex-wrap gap-2">
          <LinkButton to="/jobs" variant="primary" size="md">
            Search Live Jobs
          </LinkButton>
          <LinkButton to="/saved-jobs" variant="secondary" size="md">
            View Saved Jobs
          </LinkButton>
        </div>
      </div>
    );
  }

  const safeAppUrl =
    job.applicationUrl && isSafeHttpUrl(job.applicationUrl) ? job.applicationUrl : '';
  const stale = isListingStale(job.retrievedAt, 24);

  return (
    <div className="space-y-6">
      <div className="space-y-3 border-b border-slate-200 pb-6">
        <Link
          to="/jobs"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Live Jobs</span>
        </Link>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-blue-700">
                Real Listing · {job.sourceName}
              </span>
              {sourceOrigin === 'saved_snapshot' && (
                <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                  Loaded from Saved Snapshot
                </span>
              )}
              {stale && (
                <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                  Retrieved &gt;24h ago
                </span>
              )}
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              {job.title}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-600">
              <Link
                to={`/companies/${encodeURIComponent(job.companySlug)}/jobs`}
                className="inline-flex items-center gap-1.5 font-semibold text-slate-900 hover:text-blue-700 hover:underline"
              >
                <Building2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <span>{job.company}</span>
              </Link>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-4 w-4 text-slate-400" aria-hidden="true" />
                <span>{job.location}</span>
              </span>
              {job.postedAt && (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  <span>Posted {formatTimestampReadable(job.postedAt)}</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {job.remote && (
                <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800">
                  Remote
                </span>
              )}
              {job.jobType && JOB_TYPE_LABELS[job.jobType] && (
                <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {JOB_TYPE_LABELS[job.jobType]}
                </span>
              )}
              {job.experienceLevel && EXPERIENCE_LEVEL_LABELS[job.experienceLevel] && (
                <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {EXPERIENCE_LEVEL_LABELS[job.experienceLevel]}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant={isSaved ? 'secondary' : 'ghost'}
              size="md"
              disabled={saving}
              onClick={() => void handleToggleSave()}
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : isSaved ? (
                <BookmarkCheck className="h-4 w-4 text-blue-700" aria-hidden="true" />
              ) : (
                <Bookmark className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isSaved ? 'Saved' : 'Save Job'}</span>
            </Button>

            {linkedApplication ? (
              <Link
                to={`/applications/${encodeURIComponent(linkedApplication.id)}`}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-sm font-medium text-emerald-900 hover:bg-emerald-100 transition-colors"
              >
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                <span>
                  Tracked ({APPLICATION_STATUS_LABELS[normalizeApplicationStatus(linkedApplication.status)]})
                </span>
              </Link>
            ) : (
              <Link
                to="/applications"
                state={{
                  prefill: {
                    externalJobId: job.id,
                    company: job.company,
                    role: job.title,
                    applicationUrl: safeAppUrl,
                    location: job.location,
                    sourceName: job.sourceName,
                    fromSavedJob: isSaved,
                  } satisfies ApplicationPrefillState,
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors"
              >
                <ClipboardList className="h-4 w-4 text-blue-700" aria-hidden="true" />
                <span>Track Application</span>
              </Link>
            )}

            <Link
              to={`/jobs/${encodeURIComponent(job.id)}/gaps`}
              state={{ job }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 transition-colors"
            >
              <Target className="h-4 w-4" aria-hidden="true" />
              <span>Analyze Skill Gaps</span>
            </Link>

            {safeAppUrl && (
              <a
                href={safeAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors"
              >
                <span>Apply on Source</span>
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </div>

      {saveError && (
        <NoticeBanner variant="error" title="Could not update Saved Jobs">
          {saveError}
        </NoticeBanner>
      )}
      {saveMessage && (
        <NoticeBanner variant="success" title="Saved Jobs updated">
          {saveMessage}
        </NoticeBanner>
      )}

      {/* Live Evidence Match Overview (Zero employability score) */}
      {gapAnalysis && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-950">
                Evidence Match Against Your Profile
              </h2>
              <p className="text-xs text-slate-600">
                Grounded strictly in your {evidenceItems.length} saved Evidence Profile record(s)
                and the {gapAnalysis.summary.totalRequiredSkills} skill(s) mentioned in this real
                listing. No fabricated match percentage or score.
              </p>
            </div>
            <Link
              to={`/jobs/${encodeURIComponent(job.id)}/gaps`}
              state={{ job }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 transition-colors shrink-0"
            >
              <span>Open Full Gap Analysis &amp; Roadmap Builder</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {gapAnalysis.noSkillsExtracted ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              No explicit technical stack keywords were extracted from this listing&apos;s text.
              Review the full description below directly.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4">
                  <p className="font-mono text-[11px] font-semibold text-emerald-800">SUPPORTED</p>
                  <p className="mt-1 text-2xl font-bold text-slate-950">
                    {gapAnalysis.summary.supportedCount}
                  </p>
                  <p className="text-xs text-slate-600">Demonstrated in your evidence</p>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-4">
                  <p className="font-mono text-[11px] font-semibold text-amber-800">
                    CLAIMED_BUT_WEAK
                  </p>
                  <p className="mt-1 text-2xl font-bold text-slate-950">
                    {gapAnalysis.summary.weakCount}
                  </p>
                  <p className="text-xs text-slate-600">Mentioned, needs stronger proof</p>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50/40 p-4">
                  <p className="font-mono text-[11px] font-semibold text-red-800">ABSENT</p>
                  <p className="mt-1 text-2xl font-bold text-slate-950">
                    {gapAnalysis.summary.absentCount}
                  </p>
                  <p className="text-xs text-slate-600">Not in supplied evidence yet</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {gapAnalysis.matches.map((m) => (
                  <div
                    key={m.skill}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                  >
                    <span className="text-xs font-medium text-slate-900">{m.skill}</span>
                    <EvidenceStateBadge state={m.state} />
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* Full Plain-Text Job Description */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h2 className="text-base font-semibold text-slate-950">Job Description</h2>
          <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retrieved {formatTimestampReadable(job.retrievedAt)}</span>
          </div>
        </div>

        {job.salaryText && (
          <p className="text-sm font-medium text-emerald-800">
            Provider-listed compensation: {job.salaryText}
          </p>
        )}

        <div className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">
          {job.descriptionText ||
            job.descriptionSnippet ||
            'No extended description was returned by the provider. Use "Apply on Source" to view the full official posting.'}
        </div>

        <div className="border-t border-slate-100 pt-3 text-xs text-slate-500 flex flex-wrap justify-between gap-2">
          <span>
            Source: <strong className="text-slate-700">{job.sourceName}</strong> · Provider ID:{' '}
            <span className="font-mono">{job.externalJobId}</span>
          </span>
          <Link
            to={`/companies/${encodeURIComponent(job.companySlug)}/jobs`}
            className="font-medium text-blue-700 hover:underline"
          >
            View all live openings at {job.company}
          </Link>
        </div>
      </section>
    </div>
  );
}

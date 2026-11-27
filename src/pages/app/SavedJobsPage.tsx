import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Briefcase,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Target,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button, LinkButton } from '../../components/ui/Button';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { formatFirestoreTimestamp } from '../../lib/evidenceStore';
import { isSafeHttpUrl } from '../../lib/evidenceTypes';
import {
  EXPERIENCE_LEVEL_LABELS,
  JOB_TYPE_LABELS,
  formatTimestampReadable,
  isListingStale,
  slugifyCompanyName,
  type StoredSavedJob,
} from '../../lib/jobTypes';
import {
  removeSavedJobFromFirestore,
  subscribeToSavedJobs,
} from '../../lib/savedJobsStore';
import { subscribeToApplications } from '../../lib/applicationsStore';
import { findApplicationsForSavedJob } from '../../lib/phase6Engine';
import {
  APPLICATION_STATUS_BADGE_CLASSES,
  APPLICATION_STATUS_LABELS,
  normalizeApplicationStatus,
  type ApplicationPrefillState,
  type StoredJobApplication,
} from '../../lib/phase6Types';

export function SavedJobsPage() {
  const { user } = useAuth();
  const [savedJobs, setSavedJobs] = useState<StoredSavedJob[]>([]);
  const [applications, setApplications] = useState<StoredJobApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    setLoading(true);
    setLoadError(null);

    const unsubSaved = subscribeToSavedJobs(
      user.uid,
      (items) => {
        setSavedJobs(items);
        setLoading(false);
      },
      (err) => {
        setLoadError(err.message);
        setLoading(false);
      }
    );

    const unsubApps = subscribeToApplications(
      user.uid,
      (items) => {
        setApplications(items);
      },
      () => {
        // Non-blocking on Saved Jobs
      }
    );

    return () => {
      unsubSaved();
      unsubApps();
    };
  }, [user?.uid]);

  async function handleRemove(job: StoredSavedJob) {
    if (!user) return;
    setRemovingId(job.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      await removeSavedJobFromFirestore(user.uid, job.id);
      setActionSuccess(`Removed "${job.title}" (${job.company}) from Saved Jobs.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not remove saved job.');
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-blue-700">Saved Jobs</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Saved Jobs ({savedJobs.length})
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Stored privately in Cloud Firestore under your verified UID (
            <span className="font-mono text-xs">users/{user?.uid}/savedJobs</span>). External roles
            can close at any time—verify availability on the official source before applying, then
            record your application in the Application Tracker.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <LinkButton to="/applications" variant="secondary" size="md">
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            <span>Applications ({applications.length})</span>
          </LinkButton>
          <LinkButton to="/jobs" variant="primary" size="md">
            <Briefcase className="h-4 w-4" aria-hidden="true" />
            <span>Search Live Jobs</span>
          </LinkButton>
        </div>
      </header>

      {loadError && (
        <NoticeBanner variant="error" title="Could not read Saved Jobs from Firestore">
          {loadError}
        </NoticeBanner>
      )}

      {actionError && (
        <NoticeBanner variant="error" title="Remove failed">
          {actionError}
        </NoticeBanner>
      )}

      {actionSuccess && (
        <NoticeBanner variant="success" title="Updated">
          {actionSuccess}
        </NoticeBanner>
      )}

      {loading ? (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
          <span>Loading your saved jobs from Cloud Firestore...</span>
        </div>
      ) : savedJobs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-4">
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-base font-semibold text-slate-950">No saved jobs yet</h2>
            <p className="text-sm text-slate-600">
              Bookmark real openings while browsing Find Jobs or Companies to keep track of roles
              you want to target.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <LinkButton to="/jobs" variant="primary" size="md">
              Browse Live Jobs
            </LinkButton>
            <LinkButton to="/companies" variant="secondary" size="md">
              Browse Companies
            </LinkButton>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {savedJobs.map((job) => {
            const safeUrl =
              job.applicationUrl && isSafeHttpUrl(job.applicationUrl) ? job.applicationUrl : '';
            const stale = isListingStale(job.retrievedAt, 24);
            const companySlug = slugifyCompanyName(job.company);
            const linkedApps = findApplicationsForSavedJob(job, applications);
            const primaryApp = linkedApps[0] ?? null;
            const primaryAppStatus = primaryApp
              ? normalizeApplicationStatus(primaryApp.status)
              : null;

            const prefillState: { prefill: ApplicationPrefillState } = {
              prefill: {
                externalJobId: job.id,
                company: job.company,
                role: job.title,
                applicationUrl: safeUrl,
                location: job.location,
                sourceName: job.sourceName || job.provider,
                fromSavedJob: true,
              },
            };

            return (
              <article
                key={job.id}
                className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/jobs/${encodeURIComponent(job.id)}`}
                        className="text-base font-semibold text-slate-950 hover:text-blue-700 hover:underline"
                      >
                        {job.title}
                      </Link>
                      {job.jobType && JOB_TYPE_LABELS[job.jobType] && (
                        <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {JOB_TYPE_LABELS[job.jobType]}
                        </span>
                      )}
                      {job.experienceLevel && EXPERIENCE_LEVEL_LABELS[job.experienceLevel] && (
                        <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {EXPERIENCE_LEVEL_LABELS[job.experienceLevel]}
                        </span>
                      )}
                      {primaryApp && primaryAppStatus && (
                        <Link
                          to={`/applications/${encodeURIComponent(primaryApp.id)}`}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold hover:opacity-90 ${APPLICATION_STATUS_BADGE_CLASSES[primaryAppStatus]}`}
                        >
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          <span>
                            Tracked: {APPLICATION_STATUS_LABELS[primaryAppStatus]}
                            {linkedApps.length > 1 ? ` (+${linkedApps.length - 1})` : ''}
                          </span>
                        </Link>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <Link
                        to={`/companies/${encodeURIComponent(companySlug)}/jobs`}
                        className="inline-flex items-center gap-1.5 font-semibold text-slate-900 hover:text-blue-700 hover:underline"
                      >
                        <Building2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                        <span>{job.company}</span>
                      </Link>
                      {job.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          <span>{job.location}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {primaryApp ? (
                      <>
                        <Link
                          to={`/applications/${encodeURIComponent(primaryApp.id)}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors"
                        >
                          <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>View Application</span>
                        </Link>
                        <Link
                          to="/applications"
                          state={prefillState}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                        >
                          <span>Add Another</span>
                        </Link>
                      </>
                    ) : (
                      <Link
                        to="/applications"
                        state={prefillState}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 transition-colors"
                      >
                        <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Track Application</span>
                      </Link>
                    )}

                    <Link
                      to={`/jobs/${encodeURIComponent(job.id)}/gaps`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors"
                    >
                      <Target className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                      <span>Check Skill Gaps</span>
                    </Link>
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 transition-colors"
                      >
                        <span>Open Listing</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={removingId === job.id}
                      onClick={() => void handleRemove(job)}
                      aria-label={`Remove ${job.title} from saved jobs`}
                    >
                      {removingId === job.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-red-700" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                      )}
                      <span className="text-red-700">Remove</span>
                    </Button>
                  </div>
                </div>

                {stale && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                    <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong>Snapshot older than 24 hours:</strong> This listing was retrieved{' '}
                      {formatTimestampReadable(job.retrievedAt)} and may have changed or closed.{' '}
                      <Link
                        to={`/companies/${encodeURIComponent(companySlug)}/jobs`}
                        className="font-semibold underline"
                      >
                        Check live openings at {job.company}
                      </Link>
                      .
                    </span>
                  </div>
                )}

                {job.descriptionSnippet && (
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                    {job.descriptionSnippet}
                  </p>
                )}

                {Array.isArray(job.requiredSkills) && job.requiredSkills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {job.requiredSkills.map((sk) => (
                      <span
                        key={`${job.id}-${sk}`}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-700"
                      >
                        {sk}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                  <span>
                    Source: <strong className="text-slate-700">{job.sourceName || job.provider}</strong> ·
                    ID: <span className="font-mono">{job.externalJobId}</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      Retrieved: {formatTimestampReadable(job.retrievedAt)}
                    </span>
                    <span>Saved: {formatFirestoreTimestamp(job.savedAt)}</span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

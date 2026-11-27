import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bookmark,
  Building2,
  Calendar,
  ClipboardList,
  Clock,
  ExternalLink,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button, LinkButton } from '../../components/ui/Button';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { ApplicationForm } from '../../components/applications/ApplicationForm';
import { formatFirestoreTimestamp } from '../../lib/evidenceStore';
import { isSafeHttpUrl } from '../../lib/evidenceTypes';
import {
  createApplicationRecord,
  deleteApplicationRecord,
  subscribeToApplications,
  updateApplicationStatusOnly,
} from '../../lib/applicationsStore';
import { validateApplicationOnServer } from '../../lib/phase6Api';
import {
  filterAndSortApplications,
  findDuplicateApplications,
  type ApplicationSortOption,
} from '../../lib/phase6Engine';
import {
  APPLICATION_STATUS_BADGE_CLASSES,
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_LIST,
  DEFAULT_PRIVACY_PREFERENCES,
  IN_PROGRESS_APPLICATION_STATUSES,
  normalizeApplicationStatus,
  type ApplicationFormInput,
  type ApplicationPrefillState,
  type ApplicationStatus,
  type SanitizedApplicationData,
  type StoredJobApplication,
} from '../../lib/phase6Types';
import { subscribeToPrivacyPreferences } from '../../lib/privacyStore';

interface ApplicationsLocationState {
  prefill?: ApplicationPrefillState;
  deletedNotice?: string;
}

export function ApplicationsPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const locationState = (location.state as ApplicationsLocationState | null) ?? null;

  const [applications, setApplications] = useState<StoredJobApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [recordActivity, setRecordActivity] = useState(
    DEFAULT_PRIVACY_PREFERENCES.recordActivityHistory
  );

  const [showAddForm, setShowAddForm] = useState(Boolean(locationState?.prefill));
  const [prefillValues, setPrefillValues] = useState<Partial<ApplicationFormInput> | undefined>(
    () =>
      locationState?.prefill
        ? {
            externalJobId: locationState.prefill.externalJobId || '',
            company: locationState.prefill.company || '',
            role: locationState.prefill.role || '',
            applicationUrl: locationState.prefill.applicationUrl || '',
            status: 'applied',
          }
        : undefined
  );
  const [prefillLabel, setPrefillLabel] = useState<string | undefined>(() =>
    locationState?.prefill
      ? locationState.prefill.fromSavedJob
        ? `Saved Job (${locationState.prefill.sourceName || locationState.prefill.company})`
        : locationState.prefill.sourceName || locationState.prefill.company
      : undefined
  );

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(
    locationState?.deletedNotice || null
  );
  const [actionError, setActionError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | ApplicationStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<ApplicationSortOption>('updated_desc');

  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (locationState?.prefill) {
      setPrefillValues({
        externalJobId: locationState.prefill.externalJobId || '',
        company: locationState.prefill.company || '',
        role: locationState.prefill.role || '',
        applicationUrl: locationState.prefill.applicationUrl || '',
        status: 'applied',
      });
      setPrefillLabel(
        locationState.prefill.fromSavedJob
          ? `Saved Job (${locationState.prefill.sourceName || locationState.prefill.company})`
          : locationState.prefill.sourceName || locationState.prefill.company
      );
      setShowAddForm(true);
      // Clear router state so browser refresh does not re-open prefill unexpectedly
      navigate('/applications', { replace: true, state: null });
    } else if (locationState?.deletedNotice) {
      setActionSuccess(locationState.deletedNotice);
      navigate('/applications', { replace: true, state: null });
    }
  }, [locationState, navigate]);

  useEffect(() => {
    if (!user?.uid) return;
    setLoading(true);
    setLoadError(null);

    const unsubApps = subscribeToApplications(
      user.uid,
      (records) => {
        setApplications(records);
        setLoading(false);
      },
      (err) => {
        setLoadError(err.message);
        setLoading(false);
      }
    );

    const unsubPrefs = subscribeToPrivacyPreferences(
      user.uid,
      (prefs) => setRecordActivity(prefs.recordActivityHistory),
      () => {}
    );

    return () => {
      unsubApps();
      unsubPrefs();
    };
  }, [user?.uid]);

  const statusCounts = useMemo(() => {
    const counts = APPLICATION_STATUS_LIST.reduce<Record<ApplicationStatus, number>>(
      (acc, st) => {
        acc[st] = 0;
        return acc;
      },
      {} as Record<ApplicationStatus, number>
    );
    let inProgress = 0;
    for (const app of applications) {
      const normalized = normalizeApplicationStatus(app.status);
      counts[normalized] += 1;
      if (IN_PROGRESS_APPLICATION_STATUSES.has(normalized)) {
        inProgress += 1;
      }
    }
    return { counts, inProgress };
  }, [applications]);

  const visibleApplications = useMemo(
    () =>
      filterAndSortApplications(applications, {
        statusFilter,
        searchQuery,
        sortBy,
      }),
    [applications, statusFilter, searchQuery, sortBy]
  );

  async function handleCreateApplication(data: SanitizedApplicationData) {
    if (!user) return;
    setSubmitting(true);
    setFormError(null);
    setActionError(null);
    setActionSuccess(null);

    try {
      const idToken = await user.getIdToken(false);
      const serverValidated = await validateApplicationOnServer(idToken, data);
      await createApplicationRecord({
        uid: user.uid,
        input: serverValidated,
        recordActivity,
      });

      setShowAddForm(false);
      setPrefillValues(undefined);
      setPrefillLabel(undefined);
      setActionSuccess(
        `Saved application record for "${serverValidated.role}" at ${serverValidated.company}.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create application record.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickStatusChange(app: StoredJobApplication, nextStatus: ApplicationStatus) {
    if (!user) return;
    setUpdatingStatusId(app.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      await updateApplicationStatusOnly({
        uid: user.uid,
        applicationId: app.id,
        status: nextStatus,
        summaryLabel: `${app.role} at ${app.company}`,
        recordActivity,
      });
      setActionSuccess(
        `Updated "${app.role}" (${app.company}) status to ${APPLICATION_STATUS_LABELS[nextStatus]}.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update application status.');
    } finally {
      setUpdatingStatusId(null);
    }
  }

  async function handleConfirmDelete(app: StoredJobApplication) {
    if (!user) return;
    setDeletingId(app.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      await deleteApplicationRecord({
        uid: user.uid,
        applicationId: app.id,
        summaryLabel: `${app.role} at ${app.company}`,
        recordActivity,
      });
      setConfirmDeleteId(null);
      setActionSuccess(`Deleted application record for "${app.role}" at ${app.company}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete application record.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-blue-700">Application Tracker</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Job Applications ({applications.length})
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Manually log and track external applications under your verified account (
            <span className="font-mono text-xs">users/{user?.uid}/applications</span>). EvidenceLens
            does not submit applications to employers on your behalf.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <LinkButton to="/saved-jobs" variant="secondary" size="md">
            <Bookmark className="h-4 w-4" aria-hidden="true" />
            <span>From Saved Jobs</span>
          </LinkButton>
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={() => {
              if (showAddForm) {
                setShowAddForm(false);
                setPrefillValues(undefined);
                setPrefillLabel(undefined);
              } else {
                setFormError(null);
                setPrefillValues(undefined);
                setPrefillLabel(undefined);
                setShowAddForm(true);
              }
            }}
          >
            {showAddForm ? (
              <>
                <X className="h-4 w-4" aria-hidden="true" />
                <span>Close Form</span>
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add Application</span>
              </>
            )}
          </Button>
        </div>
      </header>

      {loadError && (
        <NoticeBanner variant="error" title="Could not read applications from Firestore">
          {loadError}
        </NoticeBanner>
      )}
      {actionError && (
        <NoticeBanner variant="error" title="Action failed">
          {actionError}
        </NoticeBanner>
      )}
      {actionSuccess && (
        <NoticeBanner variant="success" title="Application tracker updated">
          {actionSuccess}
        </NoticeBanner>
      )}

      {/* Add Application Panel */}
      {showAddForm && (
        <section
          aria-label="Add job application"
          className="rounded-xl border border-blue-200 bg-white p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-950">Record a Job Application</h2>
              <p className="text-xs text-slate-600">
                Validated on the server and saved privately in Cloud Firestore under your UID.
              </p>
            </div>
          </div>

          <ApplicationForm
            mode="create"
            initialValues={prefillValues}
            prefillSourceLabel={prefillLabel}
            onCheckDuplicates={(candidate) => findDuplicateApplications(applications, candidate)}
            submitting={submitting}
            serverError={formError}
            onSubmit={handleCreateApplication}
            onCancel={() => {
              setShowAddForm(false);
              setPrefillValues(undefined);
              setPrefillLabel(undefined);
              setFormError(null);
            }}
          />
        </section>
      )}

      {/* Real Status Breakdown Strip */}
      <section aria-label="Application status summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">In Progress</p>
          <p className="mt-1 text-2xl font-bold text-slate-950">{statusCounts.inProgress}</p>
          <p className="text-[11px] text-slate-500">Interested, Applied, Assessment, Interview</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Interviews &amp; Assessments</p>
          <p className="mt-1 text-2xl font-bold text-slate-950">
            {statusCounts.counts.assessment + statusCounts.counts.interview}
          </p>
          <p className="text-[11px] text-slate-500">
            {statusCounts.counts.assessment} assessment · {statusCounts.counts.interview} interview
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <p className="text-xs font-medium text-emerald-800">Offers</p>
          <p className="mt-1 text-2xl font-bold text-slate-950">{statusCounts.counts.offer}</p>
          <p className="text-[11px] text-slate-600">Recorded offers</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Closed</p>
          <p className="mt-1 text-2xl font-bold text-slate-950">
            {statusCounts.counts.rejected + statusCounts.counts.withdrawn}
          </p>
          <p className="text-[11px] text-slate-500">
            {statusCounts.counts.rejected} rejected · {statusCounts.counts.withdrawn} withdrawn
          </p>
        </div>
      </section>

      {/* Search, Status Filter, and Sort Controls */}
      <section
        aria-label="Filter and sort applications"
        className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="space-y-1">
            <label htmlFor="applications-search" className="block text-xs font-medium text-slate-700">
              Search by company or job title
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="applications-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search company, role, or notes..."
                className="w-full min-h-10 rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="applications-status-filter" className="block text-xs font-medium text-slate-700">
              Filter by status
            </label>
            <select
              id="applications-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ApplicationStatus)}
              className="w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700"
            >
              <option value="all">All statuses ({applications.length})</option>
              {APPLICATION_STATUS_LIST.map((st) => (
                <option key={st} value={st}>
                  {APPLICATION_STATUS_LABELS[st]} ({statusCounts.counts[st]})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="applications-sort" className="block text-xs font-medium text-slate-700">
              Sort by
            </label>
            <select
              id="applications-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ApplicationSortOption)}
              className="w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700"
            >
              <option value="updated_desc">Last updated (newest first)</option>
              <option value="updated_asc">Last updated (oldest first)</option>
              <option value="applied_desc">Application date (newest first)</option>
              <option value="applied_asc">Application date (oldest first)</option>
            </select>
          </div>
        </div>
      </section>

      {/* Applications List */}
      {loading ? (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
          <span>Loading your applications from Cloud Firestore...</span>
        </div>
      ) : applications.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-4">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-base font-semibold text-slate-950">No applications recorded yet</h2>
            <p className="text-sm text-slate-600">
              Add an application manually or start from one of your Saved Jobs to prefill the job
              title, company, and official listing URL.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button type="button" variant="primary" size="md" onClick={() => setShowAddForm(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Record First Application</span>
            </Button>
            <LinkButton to="/saved-jobs" variant="secondary" size="md">
              Browse Saved Jobs
            </LinkButton>
          </div>
        </div>
      ) : visibleApplications.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-3">
          <h2 className="text-base font-semibold text-slate-950">No matching applications</h2>
          <p className="text-sm text-slate-600">
            No recorded applications match your current search or status filter.
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setStatusFilter('all');
              setSearchQuery('');
            }}
          >
            Reset Filters
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleApplications.map((app) => {
            const normalizedStatus = normalizeApplicationStatus(app.status);
            const safeUrl =
              app.applicationUrl && isSafeHttpUrl(app.applicationUrl) ? app.applicationUrl : '';
            const isConfirmingDelete = confirmDeleteId === app.id;

            return (
              <article
                key={app.id}
                className="rounded-xl border border-slate-200 bg-white p-5 space-y-3.5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/applications/${encodeURIComponent(app.id)}`}
                        className="text-base font-semibold text-slate-950 hover:text-blue-700 hover:underline"
                      >
                        {app.role}
                      </Link>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${APPLICATION_STATUS_BADGE_CLASSES[normalizedStatus]}`}
                      >
                        {APPLICATION_STATUS_LABELS[normalizedStatus]}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                        <Building2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                        <span>{app.company}</span>
                      </span>
                      {app.appliedAt && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          <span>Applied: {app.appliedAt}</span>
                        </span>
                      )}
                      {app.nextFollowUpDate && (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                          <Clock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                          <span>Follow-up: {app.nextFollowUpDate}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <label className="sr-only" htmlFor={`quick-status-${app.id}`}>
                      Change status for {app.role} at {app.company}
                    </label>
                    <select
                      id={`quick-status-${app.id}`}
                      value={normalizedStatus}
                      disabled={updatingStatusId === app.id}
                      onChange={(e) =>
                        void handleQuickStatusChange(app, e.target.value as ApplicationStatus)
                      }
                      className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-700"
                    >
                      {APPLICATION_STATUS_LIST.map((st) => (
                        <option key={st} value={st}>
                          {APPLICATION_STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>

                    <Link
                      to={`/applications/${encodeURIComponent(app.id)}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors"
                    >
                      <span>Details &amp; Edit</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmDeleteId(isConfirmingDelete ? null : app.id)}
                      aria-label={`Delete application for ${app.role} at ${app.company}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                      <span className="text-red-700">Delete</span>
                    </Button>
                  </div>
                </div>

                {app.notes && (
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed line-clamp-2 whitespace-pre-line">
                    {app.notes}
                  </p>
                )}

                {isConfirmingDelete && (
                  <div
                    role="alert"
                    className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-950"
                  >
                    <p>
                      Permanently delete your application record for{' '}
                      <strong>
                        {app.role} at {app.company}
                      </strong>
                      ? This cannot be undone.
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={deletingId === app.id}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={deletingId === app.id}
                        onClick={() => void handleConfirmDelete(app)}
                      >
                        {deletingId === app.id && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>Confirm Delete</span>
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                  <div className="flex flex-wrap items-center gap-3">
                    {app.externalJobId && (
                      <Link
                        to={`/jobs/${encodeURIComponent(app.externalJobId)}`}
                        className="font-medium text-blue-700 hover:underline"
                      >
                        Linked Job: <span className="font-mono">{app.externalJobId}</span>
                      </Link>
                    )}
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-blue-700 hover:underline"
                      >
                        <span>External Job URL</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                  <span>Updated: {formatFirestoreTimestamp(app.updatedAt)}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

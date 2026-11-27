import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  Clock,
  Edit3,
  ExternalLink,
  Loader2,
  Target,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button, LinkButton } from '../../components/ui/Button';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { ApplicationForm } from '../../components/applications/ApplicationForm';
import { formatFirestoreTimestamp } from '../../lib/evidenceStore';
import { isSafeHttpUrl } from '../../lib/evidenceTypes';
import { formatTimestampReadable, type NormalizedJob, type StoredSavedJob } from '../../lib/jobTypes';
import { fetchLiveJobByIdApi } from '../../lib/phase5Api';
import { getSavedJobById } from '../../lib/roadmapStore';
import {
  deleteApplicationRecord,
  getApplicationById,
  updateApplicationRecord,
  updateApplicationStatusOnly,
} from '../../lib/applicationsStore';
import { validateApplicationOnServer } from '../../lib/phase6Api';
import {
  APPLICATION_STATUS_BADGE_CLASSES,
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_LIST,
  DEFAULT_PRIVACY_PREFERENCES,
  normalizeApplicationStatus,
  type ApplicationStatus,
  type SanitizedApplicationData,
  type StoredJobApplication,
} from '../../lib/phase6Types';
import { subscribeToPrivacyPreferences } from '../../lib/privacyStore';

type LinkedJobStatus =
  | { state: 'none' }
  | { state: 'loading' }
  | { state: 'live'; job: NormalizedJob; savedSnapshot: StoredSavedJob | null }
  | { state: 'saved_only_provider_unavailable'; savedSnapshot: StoredSavedJob }
  | { state: 'unavailable' };

export function ApplicationDetailPage() {
  const { applicationId = '' } = useParams<{ applicationId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [application, setApplication] = useState<StoredJobApplication | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [recordActivity, setRecordActivity] = useState(
    DEFAULT_PRIVACY_PREFERENCES.recordActivityHistory
  );

  const [linkedJob, setLinkedJob] = useState<LinkedJobStatus>({ state: 'none' });
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<{ variant: 'success' | 'error'; message: string } | null>(
    null
  );

  useEffect(() => {
    if (!user?.uid) return;
    return subscribeToPrivacyPreferences(
      user.uid,
      (prefs) => setRecordActivity(prefs.recordActivityHistory),
      () => {}
    );
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid || !applicationId) return;
    let active = true;
    setLoading(true);
    setLoadError(null);

    void (async () => {
      try {
        const record = await getApplicationById(user.uid, applicationId);
        if (!active) return;
        setApplication(record);
        setLoading(false);

        if (record?.externalJobId) {
          setLinkedJob({ state: 'loading' });
          const [savedSnap, idToken] = await Promise.all([
            getSavedJobById(user.uid, record.externalJobId).catch(() => null),
            user.getIdToken(false).catch(() => null),
          ]);
          let liveJob: NormalizedJob | null = null;
          if (idToken) {
            try {
              const liveResp = await fetchLiveJobByIdApi(idToken, record.externalJobId);
              liveJob = liveResp.job ?? null;
            } catch {
              liveJob = null;
            }
          }
          if (!active) return;
          if (liveJob) {
            setLinkedJob({ state: 'live', job: liveJob, savedSnapshot: savedSnap });
          } else if (savedSnap) {
            setLinkedJob({
              state: 'saved_only_provider_unavailable',
              savedSnapshot: savedSnap,
            });
          } else {
            setLinkedJob({ state: 'unavailable' });
          }
        } else {
          setLinkedJob({ state: 'none' });
        }
      } catch (err) {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to load application record.');
        setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [user, applicationId]);

  async function refreshRecord() {
    if (!user?.uid || !applicationId) return;
    const updated = await getApplicationById(user.uid, applicationId);
    setApplication(updated);
  }

  async function handleSaveEdit(data: SanitizedApplicationData) {
    if (!user || !application) return;
    setSaving(true);
    setFormError(null);
    setFeedback(null);
    try {
      const idToken = await user.getIdToken(false);
      const serverValidated = await validateApplicationOnServer(idToken, {
        ...data,
        externalJobId: application.externalJobId,
      });
      await updateApplicationRecord({
        uid: user.uid,
        applicationId: application.id,
        input: serverValidated,
        recordActivity,
      });
      await refreshRecord();
      setEditing(false);
      setFeedback({ variant: 'success', message: 'Application details updated in Firestore.' });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not update application.');
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickStatus(nextStatus: ApplicationStatus) {
    if (!user || !application) return;
    setStatusBusy(true);
    setFeedback(null);
    try {
      await updateApplicationStatusOnly({
        uid: user.uid,
        applicationId: application.id,
        status: nextStatus,
        summaryLabel: `${application.role} at ${application.company}`,
        recordActivity,
      });
      await refreshRecord();
      setFeedback({
        variant: 'success',
        message: `Application status changed to ${APPLICATION_STATUS_LABELS[nextStatus]}.`,
      });
    } catch (err) {
      setFeedback({
        variant: 'error',
        message: err instanceof Error ? err.message : 'Unable to update application status.',
      });
    } finally {
      setStatusBusy(false);
    }
  }

  async function handleDelete() {
    if (!user || !application) return;
    setDeleting(true);
    setFeedback(null);
    try {
      const summary = `${application.role} at ${application.company}`;
      await deleteApplicationRecord({
        uid: user.uid,
        applicationId: application.id,
        summaryLabel: summary,
        recordActivity,
      });
      navigate('/applications', {
        replace: true,
        state: { deletedNotice: `Deleted application record for "${summary}".` },
      });
    } catch (err) {
      setFeedback({
        variant: 'error',
        message: err instanceof Error ? err.message : 'Could not delete application record.',
      });
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
        <span>Loading application details from Firestore...</span>
      </div>
    );
  }

  if (loadError || !application) {
    return (
      <div className="space-y-4">
        <Link
          to="/applications"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Application Tracker</span>
        </Link>
        <NoticeBanner variant="error" title="Application record not found">
          {loadError ||
            'This application record does not exist in your account or may have been deleted.'}
        </NoticeBanner>
        <LinkButton to="/applications" variant="primary" size="md">
          Return to Applications
        </LinkButton>
      </div>
    );
  }

  const normalizedStatus = normalizeApplicationStatus(application.status);
  const safeUrl =
    application.applicationUrl && isSafeHttpUrl(application.applicationUrl)
      ? application.applicationUrl
      : '';

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="space-y-3 border-b border-slate-200 pb-6">
        <Link
          to="/applications"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Application Tracker</span>
        </Link>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-md border px-2.5 py-0.5 text-xs font-semibold ${APPLICATION_STATUS_BADGE_CLASSES[normalizedStatus]}`}
              >
                {APPLICATION_STATUS_LABELS[normalizedStatus]}
              </span>
              <span className="text-xs text-slate-500">Manual application record</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              {application.role}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                <Building2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <span>{application.company}</span>
              </span>
              {application.appliedAt && (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  <span>Applied: {application.appliedAt}</span>
                </span>
              )}
              {application.nextFollowUpDate && (
                <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                  <Clock className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  <span>Follow-up: {application.nextFollowUpDate}</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => {
                setEditing((prev) => !prev);
                setFormError(null);
              }}
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
              <span>{editing ? 'Cancel Edit' : 'Edit Application'}</span>
            </Button>

            {safeUrl && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors"
              >
                <span>Open Job URL</span>
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </div>

      {feedback && (
        <NoticeBanner variant={feedback.variant} title={feedback.variant === 'success' ? 'Updated' : 'Error'}>
          {feedback.message}
        </NoticeBanner>
      )}

      {editing ? (
        <section className="rounded-xl border border-blue-200 bg-white p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-950">Edit Application Information</h2>
          <ApplicationForm
            mode="edit"
            initialValues={{
              externalJobId: application.externalJobId,
              company: application.company,
              role: application.role,
              applicationUrl: application.applicationUrl,
              status: normalizedStatus,
              appliedAt: application.appliedAt,
              nextFollowUpDate: application.nextFollowUpDate,
              notes: application.notes,
            }}
            submitting={saving}
            serverError={formError}
            onSubmit={handleSaveEdit}
            onCancel={() => {
              setEditing(false);
              setFormError(null);
            }}
          />
        </section>
      ) : (
        <>
          {/* Quick Status Update + Key Metadata */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-950">Current Status</h2>
                <p className="text-xs text-slate-600">
                  Update your stage directly as you progress through assessments and interviews.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="detail-status-select" className="sr-only">
                  Application status
                </label>
                <select
                  id="detail-status-select"
                  value={normalizedStatus}
                  disabled={statusBusy}
                  onChange={(e) => void handleQuickStatus(e.target.value as ApplicationStatus)}
                  className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-700"
                >
                  {APPLICATION_STATUS_LIST.map((st) => (
                    <option key={st} value={st}>
                      {APPLICATION_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
                {statusBusy && (
                  <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
                )}
              </div>
            </div>

            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
              <div>
                <dt className="text-xs font-medium text-slate-500">Application Date</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {application.appliedAt || 'Not set'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Follow-up Date</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {application.nextFollowUpDate || 'No follow-up scheduled'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Job URL</dt>
                <dd className="mt-0.5 break-all">
                  {safeUrl ? (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-700 hover:underline inline-flex items-center gap-1"
                    >
                      <span>{safeUrl}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="text-slate-500">None provided</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Linked Job ID</dt>
                <dd className="mt-0.5 font-mono text-xs text-slate-800">
                  {application.externalJobId || 'Manual entry (no linked listing)'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Created</dt>
                <dd className="mt-0.5 text-slate-700">
                  {formatFirestoreTimestamp(application.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Last Updated</dt>
                <dd className="mt-0.5 text-slate-700">
                  {formatFirestoreTimestamp(application.updatedAt)}
                </dd>
              </div>
            </dl>

            <div className="border-t border-slate-100 pt-4 space-y-1.5">
              <h3 className="text-xs font-medium text-slate-500">Notes</h3>
              {application.notes ? (
                <p className="text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                  {application.notes}
                </p>
              ) : (
                <p className="text-sm text-slate-500 italic">
                  No notes recorded yet. Click Edit Application to add interview or follow-up notes.
                </p>
              )}
            </div>
          </section>

          {/* Linked Job Provider Status (Handles Unavailable Listings Honestly) */}
          {application.externalJobId && (
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <h2 className="text-base font-semibold text-slate-950">Linked Job Listing Status</h2>

              {linkedJob.state === 'loading' && (
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" aria-hidden="true" />
                  <span>Checking live provider availability and Saved Jobs snapshot...</span>
                </div>
              )}

              {linkedJob.state === 'live' && (
                <div className="space-y-3">
                  <p className="text-sm text-slate-700">
                    Active live listing on <strong>{linkedJob.job.sourceName}</strong> (retrieved{' '}
                    {formatTimestampReadable(linkedJob.job.retrievedAt)}).
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <LinkButton
                      to={`/jobs/${encodeURIComponent(application.externalJobId)}`}
                      variant="secondary"
                      size="sm"
                    >
                      View Job Details
                    </LinkButton>
                    <LinkButton
                      to={`/jobs/${encodeURIComponent(application.externalJobId)}/gaps`}
                      variant="secondary"
                      size="sm"
                    >
                      <Target className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Check Skill Gaps</span>
                    </LinkButton>
                    {linkedJob.savedSnapshot && (
                      <LinkButton to="/saved-jobs" variant="ghost" size="sm">
                        Saved in Saved Jobs
                      </LinkButton>
                    )}
                  </div>
                </div>
              )}

              {linkedJob.state === 'saved_only_provider_unavailable' && (
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                    <AlertTriangle
                      className="h-4 w-4 text-amber-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <p className="leading-relaxed">
                      <strong>Source listing currently unavailable from live provider:</strong> This
                      opening was not returned by the live provider feed and may have closed. Your
                      saved snapshot from{' '}
                      <strong>{formatTimestampReadable(linkedJob.savedSnapshot.retrievedAt)}</strong>{' '}
                      remains preserved without fabricating updated listing details.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <LinkButton
                      to={`/jobs/${encodeURIComponent(application.externalJobId)}`}
                      variant="secondary"
                      size="sm"
                    >
                      View Saved Snapshot
                    </LinkButton>
                    <LinkButton to="/saved-jobs" variant="ghost" size="sm">
                      Open Saved Jobs
                    </LinkButton>
                  </div>
                </div>
              )}

              {linkedJob.state === 'unavailable' && (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                  <AlertTriangle
                    className="h-4 w-4 text-amber-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <p className="leading-relaxed">
                    <strong>Linked listing no longer available:</strong> Job ID{' '}
                    <span className="font-mono">{application.externalJobId}</span> is no longer
                    returned by the connected job provider and is not in your Saved Jobs. Your
                    manual application record above remains intact.
                  </p>
                </div>
              )}
            </section>
          )}

          {/* Delete Application Section */}
          <section className="rounded-xl border border-red-200 bg-white p-6 space-y-3">
            <h2 className="text-sm font-semibold text-red-900">Delete Application Record</h2>
            <p className="text-xs text-slate-600">
              Deleting this record removes it permanently from your private Firestore tracker. It
              does not withdraw any application submitted externally on the employer&apos;s website.
            </p>

            {!confirmDelete ? (
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Delete Application</span>
              </Button>
            ) : (
              <div
                role="alert"
                className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-950"
              >
                <p>
                  Confirm permanent deletion of{' '}
                  <strong>
                    {application.role} at {application.company}
                  </strong>
                  ?
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    disabled={deleting}
                    onClick={() => void handleDelete()}
                  >
                    {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    <span>Yes, Delete Permanently</span>
                  </Button>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileText,
  Info,
  Loader2,
  Shield,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button, LinkButton } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import {
  formatFirestoreTimestamp,
  subscribeToUserEvidence,
  subscribeToUserResumes,
} from '../../lib/evidenceStore';
import type { RetentionMode } from '../../lib/evidenceTypes';
import { subscribeToSavedJobs } from '../../lib/savedJobsStore';
import { subscribeToCareerRoadmaps } from '../../lib/roadmapStore';
import {
  recordActivityEvent,
  subscribeToActivityEvents,
  subscribeToApplications,
} from '../../lib/applicationsStore';
import { fetchPrivacyRuntimeSummary } from '../../lib/phase6Api';
import {
  DEFAULT_PRIVACY_PREFERENCES,
  type PrivacyPreferencesInput,
  type PrivacyRuntimeSummary,
} from '../../lib/phase6Types';
import {
  clearAllUserWorkspaceData,
  deleteUserAccountAndAllData,
  deleteUserSubcollection,
  savePrivacyPreferences,
  subscribeToPrivacyPreferences,
  type UserSubcollectionName,
} from '../../lib/privacyStore';
import { FIREBASE_PROJECT_ID } from '../../lib/firebase';
import { mapFirebaseAuthError } from '../../lib/authPolicy';

interface CategorySpec {
  key: Exclude<UserSubcollectionName, 'privacyPreferences'>;
  label: string;
  firestorePath: string;
  description: string;
  count: number;
}

export function PrivacySettingsPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  const [counts, setCounts] = useState({
    resumes: 0,
    evidence: 0,
    savedJobs: 0,
    applications: 0,
    roadmaps: 0,
    activity: 0,
  });
  const [countsLoading, setCountsLoading] = useState(true);
  const [countsError, setCountsError] = useState<string | null>(null);

  const [runtimeSummary, setRuntimeSummary] = useState<PrivacyRuntimeSummary | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<PrivacyPreferencesInput>({ ...DEFAULT_PRIVACY_PREFERENCES });
  const [prefsPersisted, setPrefsPersisted] = useState(false);
  const [prefsUpdatedAt, setPrefsUpdatedAt] = useState<unknown>(undefined);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsFeedback, setPrefsFeedback] = useState<{
    variant: 'success' | 'error';
    message: string;
  } | null>(null);

  const [confirmCategory, setConfirmCategory] = useState<
    Exclude<UserSubcollectionName, 'privacyPreferences'> | null
  >(null);
  const [deletingCategory, setDeletingCategory] = useState<string | null>(null);
  const [categoryFeedback, setCategoryFeedback] = useState<{
    variant: 'success' | 'error';
    message: string;
  } | null>(null);

  // Clear all workspace data state
  const [showClearAllConfirm, setShowClearAllConfirm] = useState(false);
  const [clearAllPhrase, setClearAllPhrase] = useState('');
  const [clearingAll, setClearingAll] = useState(false);
  const [clearAllFeedback, setClearAllFeedback] = useState<{
    variant: 'success' | 'error';
    message: string;
  } | null>(null);

  // Permanent account deletion state
  const [showDeleteAccountConfirm, setShowDeleteAccountConfirm] = useState(false);
  const [deleteAccountPhrase, setDeleteAccountPhrase] = useState('');
  const [deleteAccountAcknowledged, setDeleteAccountAcknowledged] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);

  const providerIds = user?.providerData.map((p) => p.providerId).filter(Boolean) ?? [];
  const hasPasswordProvider = providerIds.includes('password');
  const hasGoogleProvider = providerIds.includes('google.com');

  useEffect(() => {
    if (!user?.uid) return;
    setCountsLoading(true);
    setCountsError(null);

    let ready = 0;
    const markReady = () => {
      ready += 1;
      if (ready >= 6) setCountsLoading(false);
    };

    const unsubResumes = subscribeToUserResumes(
      user.uid,
      (items) => {
        setCounts((prev) => ({ ...prev, resumes: items.length }));
        markReady();
      },
      (err) => {
        setCountsError(err.message);
        markReady();
      }
    );

    const unsubEvidence = subscribeToUserEvidence(
      user.uid,
      (items) => {
        setCounts((prev) => ({ ...prev, evidence: items.length }));
        markReady();
      },
      (err) => {
        setCountsError(err.message);
        markReady();
      }
    );

    const unsubSaved = subscribeToSavedJobs(
      user.uid,
      (items) => {
        setCounts((prev) => ({ ...prev, savedJobs: items.length }));
        markReady();
      },
      (err) => {
        setCountsError(err.message);
        markReady();
      }
    );

    const unsubApps = subscribeToApplications(
      user.uid,
      (items) => {
        setCounts((prev) => ({ ...prev, applications: items.length }));
        markReady();
      },
      (err) => {
        setCountsError(err.message);
        markReady();
      }
    );

    const unsubRoadmaps = subscribeToCareerRoadmaps(
      user.uid,
      (items) => {
        setCounts((prev) => ({ ...prev, roadmaps: items.length }));
        markReady();
      },
      (err) => {
        setCountsError(err.message);
        markReady();
      }
    );

    const unsubActivity = subscribeToActivityEvents(
      user.uid,
      (items) => {
        setCounts((prev) => ({ ...prev, activity: items.length }));
        markReady();
      },
      (err) => {
        setCountsError(err.message);
        markReady();
      }
    );

    const unsubPrefs = subscribeToPrivacyPreferences(
      user.uid,
      (loadedPrefs, persisted, updatedAt) => {
        setPrefs(loadedPrefs);
        setPrefsPersisted(persisted);
        setPrefsUpdatedAt(updatedAt);
      },
      () => {}
    );

    return () => {
      unsubResumes();
      unsubEvidence();
      unsubSaved();
      unsubApps();
      unsubRoadmaps();
      unsubActivity();
      unsubPrefs();
    };
  }, [user?.uid]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void (async () => {
      try {
        const idToken = await user.getIdToken(false);
        const summary = await fetchPrivacyRuntimeSummary(idToken);
        if (active) setRuntimeSummary(summary);
      } catch (err) {
        if (active) {
          setRuntimeError(
            err instanceof Error ? err.message : 'Unable to load runtime privacy disclosures.'
          );
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [user]);

  const categories: CategorySpec[] = [
    {
      key: 'resumes',
      label: 'Parsed Resume Records',
      firestorePath: `users/${user?.uid}/resumes`,
      description:
        'Structured sections (education, projects, skills, internships) and optional PII-redacted text previews. Raw PDF/DOCX binaries are never stored.',
      count: counts.resumes,
    },
    {
      key: 'evidence',
      label: 'Evidence Profile Items',
      firestorePath: `users/${user?.uid}/evidence`,
      description:
        'Skill claims, supporting project/internship descriptions, proof URLs, three-state assessments, and confirmation status.',
      count: counts.evidence,
    },
    {
      key: 'savedJobs',
      label: 'Saved Job Snapshots',
      firestorePath: `users/${user?.uid}/savedJobs`,
      description:
        'Bookmarked real job openings, extracted skill lists, source URLs, and retrieval timestamps.',
      count: counts.savedJobs,
    },
    {
      key: 'applications',
      label: 'Application Tracker Records',
      firestorePath: `users/${user?.uid}/applications`,
      description:
        'Manually recorded job applications, statuses, follow-up dates, notes, and linked job IDs.',
      count: counts.applications,
    },
    {
      key: 'roadmaps',
      label: 'Career Roadmaps',
      firestorePath: `users/${user?.uid}/roadmaps`,
      description:
        'Job-grounded skill improvement tasks, acceptance criteria, and task completion progress.',
      count: counts.roadmaps,
    },
    {
      key: 'activity',
      label: 'Workspace Activity Log',
      firestorePath: `users/${user?.uid}/activity`,
      description:
        'Timestamped records of manual workspace actions (such as recording or updating applications).',
      count: counts.activity,
    },
  ];

  const totalWorkspaceRecords =
    counts.resumes +
    counts.evidence +
    counts.savedJobs +
    counts.applications +
    counts.roadmaps +
    counts.activity;

  async function handleSavePreferences(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    setSavingPrefs(true);
    setPrefsFeedback(null);
    try {
      await savePrivacyPreferences(user.uid, prefs);
      await recordActivityEvent({
        uid: user.uid,
        action: 'Updated privacy preferences',
        relatedEntity: `Retention: ${prefs.defaultResumeRetention}, AI default: ${prefs.allowAiProcessingByDefault ? 'on' : 'off'}`,
        enabled: prefs.recordActivityHistory,
      });
      setPrefsFeedback({
        variant: 'success',
        message: 'Privacy preferences saved to Cloud Firestore and applied across your workspace.',
      });
    } catch (err) {
      setPrefsFeedback({
        variant: 'error',
        message: err instanceof Error ? err.message : 'Unable to save privacy preferences.',
      });
    } finally {
      setSavingPrefs(false);
    }
  }

  async function handleDeleteCategory(category: CategorySpec) {
    if (!user) return;
    setDeletingCategory(category.key);
    setCategoryFeedback(null);
    try {
      const deletedCount = await deleteUserSubcollection(user.uid, category.key);
      setConfirmCategory(null);
      setCategoryFeedback({
        variant: 'success',
        message: `Confirmed deletion of ${deletedCount} document${deletedCount === 1 ? '' : 's'} from ${category.label}.`,
      });
    } catch (err) {
      setCategoryFeedback({
        variant: 'error',
        message: err instanceof Error ? err.message : `Could not delete ${category.label}.`,
      });
    } finally {
      setDeletingCategory(null);
    }
  }

  async function handleClearAllWorkspaceData(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    if (clearAllPhrase.trim().toUpperCase() !== 'CLEAR MY DATA') {
      setClearAllFeedback({
        variant: 'error',
        message: 'Type CLEAR MY DATA exactly to confirm clearing all workspace records.',
      });
      return;
    }

    setClearingAll(true);
    setClearAllFeedback(null);
    try {
      const summary = await clearAllUserWorkspaceData(user.uid);
      setShowClearAllConfirm(false);
      setClearAllPhrase('');
      setClearAllFeedback({
        variant: 'success',
        message: `Confirmed deletion of ${summary.totalDeleted} workspace record${summary.totalDeleted === 1 ? '' : 's'} under your UID. Your account login and profile remain active.`,
      });
    } catch (err) {
      setClearAllFeedback({
        variant: 'error',
        message: err instanceof Error ? err.message : 'Failed to clear workspace data.',
      });
    } finally {
      setClearingAll(false);
    }
  }

  async function handleDeleteAccount(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    setDeleteAccountError(null);

    if (deleteAccountPhrase.trim().toUpperCase() !== 'DELETE MY ACCOUNT') {
      setDeleteAccountError('Type DELETE MY ACCOUNT exactly to confirm permanent account deletion.');
      return;
    }
    if (!deleteAccountAcknowledged) {
      setDeleteAccountError('Confirm that you understand this action permanently deletes your data.');
      return;
    }
    if (hasPasswordProvider && !reauthPassword.trim()) {
      setDeleteAccountError(
        'Enter your current password to verify your identity before permanent account deletion.'
      );
      return;
    }

    setDeletingAccount(true);
    try {
      await deleteUserAccountAndAllData({
        user,
        password: hasPasswordProvider ? reauthPassword : undefined,
        useGoogleReauth: !hasPasswordProvider && hasGoogleProvider,
      });
      navigate('/', { replace: true });
    } catch (err) {
      setDeleteAccountError(mapFirebaseAuthError(err, FIREBASE_PROJECT_ID));
      setDeletingAccount(false);
    }
  }

  return (
    <div className="space-y-8 max-w-4xl">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-blue-700">Privacy &amp; Data Controls</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Your Data &amp; Privacy Settings
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Inspect every private record stored under your verified UID (
            <span className="font-mono text-xs">{user?.uid}</span>), manage real workspace privacy
            defaults, or permanently delete your data.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <LinkButton to="/settings" variant="secondary" size="sm">
            Account Settings
          </LinkButton>
          <LinkButton to="/privacy" variant="ghost" size="sm">
            Public Privacy Policy
          </LinkButton>
        </div>
      </header>

      {countsError && (
        <NoticeBanner variant="error" title="Could not read all Firestore record counts">
          {countsError}
        </NoticeBanner>
      )}
      {runtimeError && (
        <NoticeBanner variant="warning" title="Runtime disclosure check unavailable">
          {runtimeError}
        </NoticeBanner>
      )}

      {/* 1. What EvidenceLens Stores (Live Inventory) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-950 flex items-center gap-2">
              <Database className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <span>What EvidenceLens Stores for Your Account</span>
            </h2>
            <p className="text-xs text-slate-600">
              All records below live strictly under <span className="font-mono">users/{user?.uid}</span>{' '}
              in Cloud Firestore and are isolated by Firestore Security Rules requiring your
              authenticated, email-verified account.
            </p>
          </div>
          <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800">
            {countsLoading ? 'Counting...' : `${totalWorkspaceRecords} workspace records`}
          </span>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-1">
          <p className="font-semibold text-slate-900">Account Profile Document (users/{user?.uid})</p>
          <p>
            Display name: <strong>{profile?.displayName || user?.displayName || 'Not set'}</strong> ·
            Email: <strong>{profile?.email || user?.email}</strong> · Target role:{' '}
            <strong>{profile?.targetRole || 'Not set'}</strong>
          </p>
        </div>

        {categoryFeedback && (
          <NoticeBanner
            variant={categoryFeedback.variant}
            title={categoryFeedback.variant === 'success' ? 'Deletion confirmed' : 'Deletion failed'}
          >
            {categoryFeedback.message}
          </NoticeBanner>
        )}

        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {categories.map((cat) => {
            const isConfirming = confirmCategory === cat.key;
            const isDeleting = deletingCategory === cat.key;
            return (
              <div key={cat.key} className="p-4 space-y-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">{cat.label}</h3>
                      <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                        {countsLoading ? '...' : `${cat.count} record${cat.count === 1 ? '' : 's'}`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{cat.description}</p>
                    <p className="font-mono text-[11px] text-slate-500">{cat.firestorePath}</p>
                  </div>

                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={countsLoading || cat.count === 0 || isDeleting}
                    onClick={() => setConfirmCategory(isConfirming ? null : cat.key)}
                    aria-label={`Delete all ${cat.label}`}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                    <span className="text-red-700">Delete Category</span>
                  </Button>
                </div>

                {isConfirming && (
                  <div
                    role="alert"
                    className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-950"
                  >
                    <p>
                      Permanently delete all <strong>{cat.count}</strong> document
                      {cat.count === 1 ? '' : 's'} in <strong>{cat.label}</strong>? Only your own
                      records under <span className="font-mono">{cat.firestorePath}</span> will be
                      deleted.
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isDeleting}
                        onClick={() => setConfirmCategory(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={isDeleting}
                        onClick={() => void handleDeleteCategory(cat)}
                      >
                        {isDeleting && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>Confirm Delete ({cat.count})</span>
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Resume & Evidence Storage Explanation */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-950 flex items-center gap-2">
          <FileText className="h-4 w-4 text-blue-700" aria-hidden="true" />
          <span>How Resume &amp; Evidence Data Are Handled</span>
        </h2>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs text-slate-700">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <p className="font-semibold text-slate-900">No Raw Resume File Storage</p>
            <p className="leading-relaxed">
              Uploaded PDF and DOCX files are parsed in server memory and immediately discarded.
              EvidenceLens does not upload raw resume binaries to Firebase Storage or server disk.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <p className="font-semibold text-slate-900">PII Redaction Before Optional AI</p>
            <p className="leading-relaxed">
              Email addresses, phone numbers, and contact identifiers are redacted before optional
              server-side Gemini parsing or coaching. AI processing is always opt-in and never runs
              with client-exposed API keys.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <p className="font-semibold text-slate-900">User-Reviewed Evidence Only</p>
            <p className="leading-relaxed">
              Extracted claims are presented for your review and confirmation before or after saving
              to <span className="font-mono">users/{user?.uid}/evidence</span>. You can edit or
              delete any individual item at any time.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <p className="font-semibold text-slate-900">No Third-Party Tracking or Ad Sales</p>
            <p className="leading-relaxed">
              EvidenceLens sets no ad trackers or analytics cookies. External job and learning links
              open on third-party sites governed by their own privacy policies.
              {runtimeSummary && (
                <span className="block mt-1 text-slate-500">
                  Server integrations active: Gemini AI (
                  {runtimeSummary.aiConfigured ? 'configured' : 'not configured'}), Adzuna (
                  {runtimeSummary.adzunaConfigured ? 'configured' : 'not configured'}), YouTube (
                  {runtimeSummary.youtubeConfigured ? 'configured' : 'not configured'}).
                </span>
              )}
            </p>
          </div>
        </div>
      </section>

      {/* 3. Supported Privacy Preferences (Every toggle is genuinely enforced across the app) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-950 flex items-center gap-2">
            <Shield className="h-4 w-4 text-blue-700" aria-hidden="true" />
            <span>Supported Privacy Preferences</span>
          </h2>
          <p className="text-xs text-slate-600">
            Every preference below is persisted in Cloud Firestore (
            <span className="font-mono">users/{user?.uid}/privacyPreferences/settings</span>) and
            enforced directly by the corresponding EvidenceLens pages.
          </p>
        </div>

        {prefsFeedback && (
          <NoticeBanner variant={prefsFeedback.variant}>{prefsFeedback.message}</NoticeBanner>
        )}

        <form onSubmit={(e) => void handleSavePreferences(e)} className="space-y-5">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-900">
              Default Resume Text Retention Mode
            </legend>
            <p className="text-xs text-slate-600">
              Preselects the retention option on the{' '}
              <Link to="/resume-upload" className="text-blue-700 underline">
                Resume Upload
              </Link>{' '}
              page (you can still override it per upload).
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
              <label
                className={`flex items-start gap-2.5 rounded-lg border p-3.5 cursor-pointer ${
                  prefs.defaultResumeRetention === 'structured_only'
                    ? 'border-blue-600 bg-blue-50/40'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <input
                  type="radio"
                  name="defaultResumeRetention"
                  value="structured_only"
                  checked={prefs.defaultResumeRetention === 'structured_only'}
                  onChange={() =>
                    setPrefs((p) => ({
                      ...p,
                      defaultResumeRetention: 'structured_only' as RetentionMode,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 text-blue-700"
                />
                <span className="space-y-0.5 text-xs">
                  <span className="block font-semibold text-slate-900">
                    Structured sections only (Recommended)
                  </span>
                  <span className="block text-slate-600">
                    Saves extracted skills and sections only; discards full extracted text preview.
                  </span>
                </span>
              </label>

              <label
                className={`flex items-start gap-2.5 rounded-lg border p-3.5 cursor-pointer ${
                  prefs.defaultResumeRetention === 'include_redacted_text'
                    ? 'border-blue-600 bg-blue-50/40'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <input
                  type="radio"
                  name="defaultResumeRetention"
                  value="include_redacted_text"
                  checked={prefs.defaultResumeRetention === 'include_redacted_text'}
                  onChange={() =>
                    setPrefs((p) => ({
                      ...p,
                      defaultResumeRetention: 'include_redacted_text' as RetentionMode,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 text-blue-700"
                />
                <span className="space-y-0.5 text-xs">
                  <span className="block font-semibold text-slate-900">
                    Include PII-redacted text preview
                  </span>
                  <span className="block text-slate-600">
                    Keeps a PII-redacted text preview in Firestore so you can review it later.
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.allowAiProcessingByDefault}
              onChange={(e) =>
                setPrefs((p) => ({ ...p, allowAiProcessingByDefault: e.target.checked }))
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
            />
            <span className="space-y-0.5 text-xs">
              <span className="block text-sm font-medium text-slate-900">
                Enable optional AI assistance by default
              </span>
              <span className="block text-slate-600 leading-relaxed">
                Pre-checks optional server-side Gemini refinement on Resume Upload and Job Skill Gap
                roadmap generation. When unchecked, AI remains strictly off until you explicitly opt
                in on a page.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.recordActivityHistory}
              onChange={(e) => setPrefs((p) => ({ ...p, recordActivityHistory: e.target.checked }))}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
            />
            <span className="space-y-0.5 text-xs">
              <span className="block text-sm font-medium text-slate-900">
                Record workspace activity log entries
              </span>
              <span className="block text-slate-600 leading-relaxed">
                When enabled, creating, updating, or deleting applications writes a timestamped entry
                to <span className="font-mono">users/{user?.uid}/activity</span> for your Dashboard
                Recent Activity feed.
              </span>
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <p className="text-xs text-slate-500">
              {prefsPersisted
                ? `Last saved: ${formatFirestoreTimestamp(prefsUpdatedAt)}`
                : 'Using privacy-minimized defaults (not yet saved to Firestore).'}
            </p>
            <Button type="submit" variant="primary" size="md" disabled={savingPrefs}>
              {savingPrefs && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>Save Privacy Preferences</span>
            </Button>
          </div>
        </form>
      </section>

      {/* 4. Clear All Workspace Data (Keep Account Active) */}
      <section className="rounded-xl border border-amber-200 bg-white p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-950 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" />
            <span>Clear All Workspace Data (Keep Account)</span>
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Permanently deletes all your resumes, evidence items, saved jobs, applications,
            roadmaps, and activity entries under <span className="font-mono">users/{user?.uid}</span>
            . Your Firebase login, verified email, profile preferences, and shared system data are
            not affected.
          </p>
        </div>

        {clearAllFeedback && (
          <NoticeBanner variant={clearAllFeedback.variant}>{clearAllFeedback.message}</NoticeBanner>
        )}

        {!showClearAllConfirm ? (
          <Button
            type="button"
            variant="secondary"
            size="md"
            disabled={totalWorkspaceRecords === 0}
            onClick={() => {
              setShowClearAllConfirm(true);
              setClearAllFeedback(null);
            }}
          >
            <Trash2 className="h-4 w-4 text-amber-800" aria-hidden="true" />
            <span>
              {totalWorkspaceRecords === 0
                ? 'No Workspace Data to Clear'
                : `Clear All Workspace Data (${totalWorkspaceRecords} records)`}
            </span>
          </Button>
        ) : (
          <form
            onSubmit={(e) => void handleClearAllWorkspaceData(e)}
            className="rounded-lg border border-amber-300 bg-amber-50 p-4 space-y-4"
          >
            <p className="text-xs text-amber-950 leading-relaxed">
              This will permanently delete <strong>{totalWorkspaceRecords}</strong> document
              {totalWorkspaceRecords === 1 ? '' : 's'} across Resumes, Evidence Profile, Saved Jobs,
              Applications, Roadmaps, and Activity Log. This cannot be undone.
            </p>
            <FormField
              id="clear-all-confirm-input"
              label="Type CLEAR MY DATA to confirm"
              placeholder="CLEAR MY DATA"
              value={clearAllPhrase}
              onChange={(e) => setClearAllPhrase(e.target.value)}
              autoComplete="off"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={clearingAll}
                onClick={() => {
                  setShowClearAllConfirm(false);
                  setClearAllPhrase('');
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="danger"
                size="sm"
                disabled={clearingAll || clearAllPhrase.trim().toUpperCase() !== 'CLEAR MY DATA'}
              >
                {clearingAll && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>Permanently Clear Workspace Data</span>
              </Button>
            </div>
          </form>
        )}
      </section>

      {/* 5. Permanent Account & Data Deletion */}
      <section className="rounded-xl border border-red-200 bg-white p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-red-900 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-red-700" aria-hidden="true" />
            <span>Delete Account &amp; All Personal Data</span>
          </h2>
          <p className="text-xs text-slate-700 leading-relaxed">
            Review the consequences carefully before proceeding:
          </p>
          <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1 pt-1">
            <li>
              Permanently deletes your Firestore profile (<span className="font-mono">users/{user?.uid}</span>)
              and all {totalWorkspaceRecords} records across Resumes, Evidence Profile, Saved Jobs,
              Applications, Career Roadmaps, Activity Log, and Privacy Preferences.
            </li>
            <li>Permanently deletes your Firebase Authentication account and ends your session.</li>
            <li>
              Does <strong>not</strong> affect any other users&apos; records or shared job provider
              feeds, and does <strong>not</strong> withdraw applications you already submitted
              directly on employer websites.
            </li>
            <li>
              This action is irreversible. Deletion is only reported as complete after Firebase
              confirms both Firestore and Authentication removal.
            </li>
          </ul>
        </div>

        {deleteAccountError && (
          <NoticeBanner variant="error" title="Account deletion did not complete">
            {deleteAccountError}
          </NoticeBanner>
        )}

        {!showDeleteAccountConfirm ? (
          <Button
            type="button"
            variant="danger"
            size="md"
            onClick={() => {
              setShowDeleteAccountConfirm(true);
              setDeleteAccountError(null);
            }}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Request Account Deletion</span>
          </Button>
        ) : (
          <form
            onSubmit={(e) => void handleDeleteAccount(e)}
            className="rounded-lg border border-red-300 bg-red-50/70 p-5 space-y-4"
          >
            <p className="text-xs font-semibold text-red-950">
              Final Confirmation Required — Permanent Account Removal
            </p>

            {hasPasswordProvider ? (
              <FormField
                id="delete-account-password"
                label="Confirm your current password *"
                type="password"
                allowPasswordToggle
                value={reauthPassword}
                onChange={(e) => setReauthPassword(e.target.value)}
                placeholder="Enter your account password"
                hint="Firebase requires fresh re-authentication before permanently deleting your account."
                required
              />
            ) : hasGoogleProvider ? (
              <p className="text-xs text-red-900">
                When you click confirm, a Google sign-in popup will verify your identity before your
                records and account are permanently deleted.
              </p>
            ) : null}

            <FormField
              id="delete-account-phrase"
              label="Type DELETE MY ACCOUNT to confirm *"
              placeholder="DELETE MY ACCOUNT"
              value={deleteAccountPhrase}
              onChange={(e) => setDeleteAccountPhrase(e.target.value)}
              autoComplete="off"
              required
            />

            <label className="flex items-start gap-2.5 text-xs text-red-950 cursor-pointer">
              <input
                type="checkbox"
                checked={deleteAccountAcknowledged}
                onChange={(e) => setDeleteAccountAcknowledged(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-red-400 text-red-700"
              />
              <span>
                I understand that my EvidenceLens profile, resumes, evidence items, saved jobs,
                roadmaps, applications, and login account will be permanently deleted and cannot be
                recovered.
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={deletingAccount}
                onClick={() => {
                  setShowDeleteAccountConfirm(false);
                  setDeleteAccountPhrase('');
                  setReauthPassword('');
                  setDeleteAccountAcknowledged(false);
                  setDeleteAccountError(null);
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="danger"
                size="sm"
                disabled={
                  deletingAccount ||
                  deleteAccountPhrase.trim().toUpperCase() !== 'DELETE MY ACCOUNT' ||
                  !deleteAccountAcknowledged ||
                  (hasPasswordProvider && !reauthPassword.trim())
                }
              >
                {deletingAccount && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>Permanently Delete Account &amp; Data</span>
              </Button>
            </div>
          </form>
        )}
      </section>

      {/* 6. Honest Scope Disclosure: Not Implemented in Phase 6 */}
      <section className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-2.5">
        <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <Info className="h-4 w-4 text-slate-600" aria-hidden="true" />
          <span>Privacy Features Not Implemented in Phase 6</span>
        </h2>
        <p className="text-xs text-slate-600">
          EvidenceLens does not render nonfunctional toggles. The following capabilities are not
          implemented in the current release:
        </p>
        <ul className="space-y-1 text-xs text-slate-700">
          {(
            runtimeSummary?.notImplementedControls ?? [
              'Automated scheduled retention timers / auto-expiry jobs',
              'Downloadable ZIP/JSON archive export of account records',
              'Deleting applications or data you submitted directly on external employer websites',
            ]
          ).map((item) => (
            <li key={item} className="flex items-start gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

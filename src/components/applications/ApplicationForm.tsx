import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ExternalLink, Info, Loader2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { NoticeBanner } from '../ui/NoticeBanner';
import {
  APPLICATION_CONSTRAINTS,
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_LIST,
  getTodayIsoDate,
  sanitizeApplicationInput,
  type ApplicationFormInput,
  type ApplicationStatus,
  type SanitizedApplicationData,
} from '../../lib/phase6Types';
import type { DuplicateMatch } from '../../lib/phase6Engine';

interface ApplicationFormProps {
  mode: 'create' | 'edit';
  initialValues?: Partial<ApplicationFormInput>;
  prefillSourceLabel?: string;
  duplicateMatches?: DuplicateMatch[];
  onCheckDuplicates?: (candidate: {
    externalJobId?: string;
    company: string;
    role: string;
    applicationUrl?: string;
  }) => DuplicateMatch[];
  submitting: boolean;
  serverError: string | null;
  onSubmit: (data: SanitizedApplicationData) => Promise<void>;
  onCancel?: () => void;
}

export function ApplicationForm({
  mode,
  initialValues,
  prefillSourceLabel,
  duplicateMatches: externalDuplicateMatches,
  onCheckDuplicates,
  submitting,
  serverError,
  onSubmit,
  onCancel,
}: ApplicationFormProps) {
  const [role, setRole] = useState(initialValues?.role ?? '');
  const [company, setCompany] = useState(initialValues?.company ?? '');
  const [applicationUrl, setApplicationUrl] = useState(initialValues?.applicationUrl ?? '');
  const [externalJobId, setExternalJobId] = useState(initialValues?.externalJobId ?? '');
  const [status, setStatus] = useState<ApplicationStatus>(initialValues?.status ?? 'applied');
  const [appliedAt, setAppliedAt] = useState(
    initialValues?.appliedAt !== undefined
      ? initialValues.appliedAt
      : mode === 'create'
        ? getTodayIsoDate()
        : ''
  );
  const [nextFollowUpDate, setNextFollowUpDate] = useState(initialValues?.nextFollowUpDate ?? '');
  const [notes, setNotes] = useState(initialValues?.notes ?? '');

  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof ApplicationFormInput, string>>
  >({});
  const [allowDuplicate, setAllowDuplicate] = useState(false);

  useEffect(() => {
    if (!initialValues) return;
    setRole(initialValues.role ?? '');
    setCompany(initialValues.company ?? '');
    setApplicationUrl(initialValues.applicationUrl ?? '');
    setExternalJobId(initialValues.externalJobId ?? '');
    setStatus(initialValues.status ?? 'applied');
    setAppliedAt(
      initialValues.appliedAt !== undefined
        ? initialValues.appliedAt
        : mode === 'create'
          ? getTodayIsoDate()
          : ''
    );
    setNextFollowUpDate(initialValues.nextFollowUpDate ?? '');
    setNotes(initialValues.notes ?? '');
    setAllowDuplicate(false);
    setFieldErrors({});
  }, [initialValues, mode]);

  const computedDuplicates = onCheckDuplicates
    ? onCheckDuplicates({
        externalJobId,
        company,
        role,
        applicationUrl,
      })
    : (externalDuplicateMatches ?? []);

  const hasDuplicates = computedDuplicates.length > 0;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFieldErrors({});

    const validation = sanitizeApplicationInput({
      externalJobId,
      company,
      role,
      applicationUrl,
      status,
      notes,
      appliedAt,
      nextFollowUpDate,
    });

    if (!validation.valid) {
      setFieldErrors(validation.fieldErrors);
      return;
    }

    if (mode === 'create' && hasDuplicates && !allowDuplicate) {
      return;
    }

    await onSubmit(validation.data);
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
      <div className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-950">
        <Info className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong>Manual Application Record:</strong> EvidenceLens tracks applications you record
          here for your personal organization. It does <strong>not</strong> submit applications to
          employers on your behalf.
        </p>
      </div>

      {prefillSourceLabel && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
          <span>
            Prefilled from <strong>{prefillSourceLabel}</strong>
            {externalJobId ? (
              <>
                {' '}
                · Linked job ID: <span className="font-mono text-[11px]">{externalJobId}</span>
              </>
            ) : null}
          </span>
          {externalJobId && (
            <Link
              to={`/jobs/${encodeURIComponent(externalJobId)}`}
              className="font-medium text-blue-700 hover:underline inline-flex items-center gap-1"
            >
              <span>View Job Details</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </Link>
          )}
        </div>
      )}

      {serverError && (
        <NoticeBanner variant="error" title="Could not save application">
          {serverError}
        </NoticeBanner>
      )}

      {mode === 'create' && hasDuplicates && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 space-y-3 text-xs text-amber-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1.5">
              <p className="font-semibold text-sm text-amber-950">
                Similar application already recorded
              </p>
              <p className="leading-relaxed">
                You already have {computedDuplicates.length} application record
                {computedDuplicates.length === 1 ? '' : 's'} matching this job:
              </p>
              <ul className="space-y-1">
                {computedDuplicates.slice(0, 3).map((match) => (
                  <li key={match.application.id} className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      {match.application.role} at {match.application.company}
                    </span>
                    <span className="text-amber-800">
                      ({APPLICATION_STATUS_LABELS[match.application.status === 'saved' ? 'interested' : match.application.status]})
                    </span>
                    <Link
                      to={`/applications/${encodeURIComponent(match.application.id)}`}
                      className="font-semibold text-blue-800 underline"
                    >
                      Open existing record
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <label className="flex items-start gap-2 pt-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={allowDuplicate}
              onChange={(e) => setAllowDuplicate(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-amber-400 text-blue-700"
            />
            <span className="text-xs font-medium text-amber-950">
              I understand a record already exists and explicitly want to create another application
              entry for this role.
            </span>
          </label>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField
          id={`app-role-${mode}`}
          label="Job Title *"
          placeholder="e.g., Backend Engineer Intern"
          value={role}
          maxLength={APPLICATION_CONSTRAINTS.ROLE_MAX}
          onChange={(e) => setRole(e.target.value)}
          error={fieldErrors.role}
          required
        />

        <FormField
          id={`app-company-${mode}`}
          label="Company Name *"
          placeholder="e.g., Razorpay"
          value={company}
          maxLength={APPLICATION_CONSTRAINTS.COMPANY_MAX}
          onChange={(e) => setCompany(e.target.value)}
          error={fieldErrors.company}
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <label
            htmlFor={`app-status-${mode}`}
            className="block text-sm font-medium text-slate-800"
          >
            Application Status *
          </label>
          <select
            id={`app-status-${mode}`}
            value={status}
            onChange={(e) => setStatus(e.target.value as ApplicationStatus)}
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 hover:border-slate-400 focus:border-blue-700"
          >
            {APPLICATION_STATUS_LIST.map((st) => (
              <option key={st} value={st}>
                {APPLICATION_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
          {fieldErrors.status && (
            <p role="alert" className="text-xs text-red-700">
              {fieldErrors.status}
            </p>
          )}
        </div>

        <FormField
          id={`app-date-${mode}`}
          label="Application Date"
          type="date"
          value={appliedAt}
          onChange={(e) => setAppliedAt(e.target.value)}
          error={fieldErrors.appliedAt}
          hint="Optional if status is Interested"
        />

        <FormField
          id={`app-followup-${mode}`}
          label="Follow-up Date (optional)"
          type="date"
          value={nextFollowUpDate}
          onChange={(e) => setNextFollowUpDate(e.target.value)}
          error={fieldErrors.nextFollowUpDate}
          hint="Reminder date to check back"
        />
      </div>

      <FormField
        id={`app-url-${mode}`}
        label="Job Listing / Application URL"
        type="url"
        placeholder="https://boards.greenhouse.io/..."
        value={applicationUrl}
        maxLength={APPLICATION_CONSTRAINTS.APPLICATION_URL_MAX}
        onChange={(e) => setApplicationUrl(e.target.value)}
        error={fieldErrors.applicationUrl}
        hint="Official employer posting or careers portal link (https:// or http://)"
      />

      <div className="space-y-1.5">
        <label htmlFor={`app-notes-${mode}`} className="block text-sm font-medium text-slate-800">
          Notes
        </label>
        <textarea
          id={`app-notes-${mode}`}
          rows={4}
          value={notes}
          maxLength={APPLICATION_CONSTRAINTS.NOTES_MAX}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Referral details, resume version used, interview rounds, recruiter feedback, or key questions..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-700"
        />
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>{fieldErrors.notes ? <span className="text-red-700">{fieldErrors.notes}</span> : 'Private to your verified account'}</span>
          <span>
            {notes.length}/{APPLICATION_CONSTRAINTS.NOTES_MAX}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
        {onCancel && (
          <Button type="button" variant="secondary" size="md" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          variant="primary"
          size="md"
          disabled={submitting || (mode === 'create' && hasDuplicates && !allowDuplicate)}
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          <span>{mode === 'create' ? 'Save Application Record' : 'Save Changes'}</span>
        </Button>
      </div>
    </form>
  );
}

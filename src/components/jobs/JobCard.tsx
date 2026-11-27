import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  BookmarkCheck,
  Building2,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Target,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { isSafeHttpUrl } from '../../lib/evidenceTypes';
import {
  EXPERIENCE_LEVEL_LABELS,
  JOB_TYPE_LABELS,
  formatTimestampReadable,
  isListingStale,
  type NormalizedJob,
} from '../../lib/jobTypes';

interface JobCardProps {
  job: NormalizedJob;
  isSaved: boolean;
  saving: boolean;
  onToggleSave: (job: NormalizedJob) => void;
}

export function JobCard({ job, isSaved, saving, onToggleSave }: JobCardProps) {
  const [expanded, setExpanded] = useState(false);

  const safeAppUrl =
    job.applicationUrl && isSafeHttpUrl(job.applicationUrl) ? job.applicationUrl : '';
  const stale = isListingStale(job.retrievedAt, 24);
  const hasLongDescription = job.descriptionText.length > job.descriptionSnippet.length + 20;

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 space-y-3.5 transition-colors hover:border-slate-300">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/jobs/${encodeURIComponent(job.id)}`}
              state={{ job }}
              className="text-base font-semibold text-slate-950 leading-snug hover:text-blue-700 hover:underline underline-offset-2"
            >
              {job.title}
            </Link>
            {job.remote && (
              <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-800">
                Remote
              </span>
            )}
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
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <Link
              to={`/companies/${encodeURIComponent(job.companySlug)}/jobs`}
              className="inline-flex items-center gap-1.5 font-semibold text-slate-900 hover:text-blue-700 underline-offset-2 hover:underline"
            >
              <Building2 className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <span>{job.company}</span>
            </Link>

            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span>{job.location}</span>
            </span>

            {job.postedAt && (
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span>Posted {formatTimestampReadable(job.postedAt)}</span>
              </span>
            )}
          </div>

          {job.salaryText && (
            <p className="text-xs font-medium text-emerald-800">
              Provider-listed compensation: {job.salaryText}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant={isSaved ? 'secondary' : 'ghost'}
            size="sm"
            disabled={saving}
            onClick={() => onToggleSave(job)}
            aria-label={isSaved ? `Remove saved job ${job.title}` : `Save job ${job.title}`}
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : isSaved ? (
              <BookmarkCheck className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
            ) : (
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isSaved ? 'Saved' : 'Save'}</span>
          </Button>

          <Link
            to={`/jobs/${encodeURIComponent(job.id)}/gaps`}
            state={{ job }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors"
          >
            <Target className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
            <span>Match &amp; Gaps</span>
          </Link>

          {safeAppUrl ? (
            <a
              href={safeAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 transition-colors"
            >
              <span>Apply on Source</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : (
            <span className="text-xs text-slate-500">Application URL unavailable</span>
          )}
        </div>
      </div>

      {/* Plain-text description (never raw HTML) */}
      {job.descriptionSnippet && (
        <div className="space-y-2">
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
            {expanded && job.descriptionText ? job.descriptionText : job.descriptionSnippet}
          </p>
          {hasLongDescription && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
            >
              {expanded ? (
                <>
                  <span>Hide full description</span>
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              ) : (
                <>
                  <span>Read full description</span>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          )}
        </div>
      )}

      {/* Extracted technical skills from real listing text */}
      {job.requiredSkills.length > 0 && (
        <div className="space-y-1">
          <p className="text-[11px] font-medium text-slate-500">
            Skills mentioned in listing ({job.requiredSkills.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {job.requiredSkills.map((skill) => (
              <span
                key={`${job.id}-${skill}`}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-700"
              >
                {skill}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Source attribution & retrieval timestamp */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-700">Source: {job.sourceName}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-[10px]">ID: {job.externalJobId}</span>
        </div>
        <div className="inline-flex items-center gap-1.5">
          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Retrieved {formatTimestampReadable(job.retrievedAt)}</span>
          {stale && (
            <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800">
              Snapshot &gt;24h old
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

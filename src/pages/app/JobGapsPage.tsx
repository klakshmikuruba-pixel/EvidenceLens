import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  Compass,
  ExternalLink,
  FilePlus2,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useResolvedJob } from '../../hooks/useResolvedJob';
import { Button, LinkButton } from '../../components/ui/Button';
import { EvidenceStateBadge } from '../../components/ui/EvidenceStateBadge';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { subscribeToUserEvidence } from '../../lib/evidenceStore';
import {
  CONFIRMATION_STATUS_LABELS,
  SOURCE_SECTION_LABELS,
  isSafeHttpUrl,
  type ConfirmationStatus,
  type SourceSection,
  type StoredEvidenceItem,
} from '../../lib/evidenceTypes';
import { formatTimestampReadable } from '../../lib/jobTypes';
import { analyzeJobGapsApi, generateRoadmapApi } from '../../lib/phase5Api';
import { analyzeJobSkillGaps } from '../../lib/phase5Engine';
import { createCareerRoadmap } from '../../lib/roadmapStore';
import { subscribeToPrivacyPreferences } from '../../lib/privacyStore';
import type { GapCoachResponse } from '../../lib/phase5Types';

export function JobGapsPage() {
  const { jobId = '' } = useParams<{ jobId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { job, loading: jobLoading, error: jobError } = useResolvedJob(jobId);

  const [evidenceItems, setEvidenceItems] = useState<StoredEvidenceItem[]>([]);
  const [evidenceLoading, setEvidenceLoading] = useState(true);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  const [coachResult, setCoachResult] = useState<GapCoachResponse | null>(null);
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);

  const [useAiForRoadmap, setUseAiForRoadmap] = useState(false);
  const [creatingRoadmap, setCreatingRoadmap] = useState(false);
  const [roadmapError, setRoadmapError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    setEvidenceLoading(true);
    const unsubEv = subscribeToUserEvidence(
      user.uid,
      (items) => {
        setEvidenceItems(items);
        setEvidenceLoading(false);
      },
      (err) => {
        setEvidenceError(err.message);
        setEvidenceLoading(false);
      }
    );
    let appliedInitialPrefs = false;
    const unsubPrefs = subscribeToPrivacyPreferences(
      user.uid,
      (prefs) => {
        if (!appliedInitialPrefs) {
          appliedInitialPrefs = true;
          setUseAiForRoadmap(prefs.allowAiProcessingByDefault);
        }
      },
      () => {}
    );
    return () => {
      unsubEv();
      unsubPrefs();
    };
  }, [user?.uid]);

  const analysis = useMemo(() => {
    if (!job) return null;
    return analyzeJobSkillGaps(job, evidenceItems);
  }, [job, evidenceItems]);

  const gapSkills = useMemo(() => {
    if (!analysis) return [];
    return analysis.matches
      .filter((m) => m.state === 'CLAIMED_BUT_WEAK' || m.state === 'ABSENT')
      .map((m) => m.skill);
  }, [analysis]);

  async function handleRequestAiCoaching() {
    if (!user || !job) return;
    setCoachLoading(true);
    setCoachError(null);
    try {
      const idToken = await user.getIdToken(false);
      const res = await analyzeJobGapsApi(idToken, {
        job,
        evidenceItems,
        useAi: true,
      });
      setCoachResult(res);
    } catch (err) {
      setCoachError(err instanceof Error ? err.message : 'Could not run AI gap explanation.');
    } finally {
      setCoachLoading(false);
    }
  }

  async function handleCreateRoadmap() {
    if (!user || !job || !analysis) return;
    setCreatingRoadmap(true);
    setRoadmapError(null);
    try {
      const idToken = await user.getIdToken(false);
      const generated = await generateRoadmapApi(idToken, {
        job,
        evidenceItems,
        useAi: useAiForRoadmap,
      });

      const roadmapId = await createCareerRoadmap({
        uid: user.uid,
        targetRole: generated.targetRole,
        targetJobIds: generated.targetJobIds,
        tasks: generated.tasks,
      });

      navigate('/roadmap', {
        state: {
          justCreatedRoadmapId: roadmapId,
          aiNotice: generated.aiNotice,
        },
      });
    } catch (err) {
      setRoadmapError(
        err instanceof Error ? err.message : 'Unable to create your Career Roadmap.'
      );
    } finally {
      setCreatingRoadmap(false);
    }
  }

  if (jobLoading || evidenceLoading) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
        <span>Comparing real job requirements against your Evidence Profile...</span>
      </div>
    );
  }

  if (!job || !analysis) {
    return (
      <div className="space-y-4">
        <Link
          to="/jobs"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Live Jobs</span>
        </Link>
        <NoticeBanner variant="error" title="Could not load job for gap analysis">
          {jobError || 'Select a real job from Live Jobs or Saved Jobs to run skill gap analysis.'}
        </NoticeBanner>
        <div className="flex gap-2">
          <LinkButton to="/jobs" variant="primary" size="md">
            Find Jobs
          </LinkButton>
          <LinkButton to="/saved-jobs" variant="secondary" size="md">
            Saved Jobs
          </LinkButton>
        </div>
      </div>
    );
  }

  const allSupported =
    !analysis.noSkillsExtracted &&
    analysis.summary.weakCount === 0 &&
    analysis.summary.absentCount === 0;

  return (
    <div className="space-y-6">
      <header className="space-y-3 border-b border-slate-200 pb-6">
        <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-600">
          <Link
            to={`/jobs/${encodeURIComponent(job.id)}`}
            state={{ job }}
            className="inline-flex items-center gap-1 hover:text-slate-950"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Job Details</span>
          </Link>
          <span aria-hidden="true">·</span>
          <Link to="/jobs" className="hover:text-slate-950">
            Live Jobs
          </Link>
          <span aria-hidden="true">·</span>
          <Link to="/evidence-profile" className="hover:text-slate-950">
            Evidence Profile ({evidenceItems.length})
          </Link>
        </div>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-blue-700">
              Phase 5 · Evidence-Based Skill Gap Analysis
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              {job.title}
            </h1>
            <p className="text-sm text-slate-600 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                <Building2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
                {job.company}
              </span>
              <span aria-hidden="true">·</span>
              <span>{job.location}</span>
              <span aria-hidden="true">·</span>
              <span>Source: {job.sourceName}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {gapSkills.length > 0 && (
              <LinkButton
                to={`/learning?skills=${encodeURIComponent(gapSkills.slice(0, 6).join(','))}`}
                variant="secondary"
                size="md"
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                Resources for Gaps
              </LinkButton>
            )}
            <LinkButton
              to={`/evidence-submit?jobId=${encodeURIComponent(job.id)}`}
              variant="secondary"
              size="md"
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              Submit New Evidence
            </LinkButton>
          </div>
        </div>
      </header>

      {evidenceError && (
        <NoticeBanner variant="error" title="Could not read your Evidence Profile">
          {evidenceError}
        </NoticeBanner>
      )}

      {evidenceItems.length === 0 && (
        <NoticeBanner variant="warning" title="Your Evidence Profile has no saved entries yet">
          Every required skill below is marked <span className="font-mono">ABSENT</span> only
          because you have not uploaded a resume or added project evidence yet.{' '}
          <Link to="/resume-upload" className="font-semibold underline">
            Upload a resume
          </Link>{' '}
          or{' '}
          <Link to="/evidence-submit" className="font-semibold underline">
            submit project evidence
          </Link>{' '}
          to see accurate matches immediately.
        </NoticeBanner>
      )}

      {/* Honest 3-state factual summary — zero employability score */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-medium text-slate-600">Skills in Listing</p>
            <p className="mt-1 text-2xl font-bold text-slate-950">
              {analysis.summary.totalRequiredSkills}
            </p>
            <p className="text-[11px] text-slate-500">
              Retrieved {formatTimestampReadable(job.retrievedAt)}
            </p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4">
            <p className="font-mono text-[11px] font-semibold text-emerald-800">SUPPORTED</p>
            <p className="mt-1 text-2xl font-bold text-slate-950">
              {analysis.summary.supportedCount}
            </p>
            <p className="text-xs text-slate-600">Backed by saved evidence</p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-4">
            <p className="font-mono text-[11px] font-semibold text-amber-800">CLAIMED_BUT_WEAK</p>
            <p className="mt-1 text-2xl font-bold text-slate-950">{analysis.summary.weakCount}</p>
            <p className="text-xs text-slate-600">Needs stronger artifact proof</p>
          </div>
          <div className="rounded-lg border border-red-200 bg-red-50/40 p-4">
            <p className="font-mono text-[11px] font-semibold text-red-800">ABSENT</p>
            <p className="mt-1 text-2xl font-bold text-slate-950">{analysis.summary.absentCount}</p>
            <p className="text-xs text-slate-600">Not in supplied evidence</p>
          </div>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
          {analysis.disclaimer}
        </p>
      </section>

      {/* Action Bar: Create Career Roadmap & Optional Gemini Explanation */}
      {!analysis.noSkillsExtracted && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-950">
                Turn Real Gaps Into a Practical Career Roadmap
              </h2>
              <p className="text-xs text-slate-600 max-w-2xl">
                {allSupported
                  ? 'All skills mentioned in this listing are already SUPPORTED in your Evidence Profile.'
                  : `Generate a job-grounded build roadmap for the ${gapSkills.length} gap skill(s) (${analysis.summary.weakCount} weak, ${analysis.summary.absentCount} absent) and track task completion in Cloud Firestore.`}
              </p>
            </div>

            {!allSupported && (
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useAiForRoadmap}
                    onChange={(e) => setUseAiForRoadmap(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  <span>Tailor project briefs with Gemini (non-PII)</span>
                </label>

                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  disabled={creatingRoadmap}
                  onClick={() => void handleCreateRoadmap()}
                >
                  {creatingRoadmap ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Compass className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {creatingRoadmap ? 'Creating Roadmap...' : 'Create Career Roadmap'}
                  </span>
                </Button>
              </div>
            )}
          </div>

          {roadmapError && (
            <NoticeBanner variant="error" title="Roadmap creation failed">
              {roadmapError}
            </NoticeBanner>
          )}

          {!allSupported && (
            <div className="border-t border-slate-100 pt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                Want an explanation of which gaps to prioritize first for {job.company}?
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={coachLoading}
                onClick={() => void handleRequestAiCoaching()}
              >
                {coachLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{coachLoading ? 'Generating...' : 'Optional AI Gap Explanation'}</span>
              </Button>
            </div>
          )}

          {coachError && (
            <NoticeBanner variant="error" title="AI explanation unavailable">
              {coachError}
            </NoticeBanner>
          )}

          {coachResult && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 space-y-3">
              <p className="text-xs font-medium text-blue-900">{coachResult.aiNotice}</p>
              {coachResult.coachingSummary && (
                <p className="text-sm text-slate-800 leading-relaxed">
                  {coachResult.coachingSummary}
                </p>
              )}
              {coachResult.priorityActions.length > 0 && (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {coachResult.priorityActions.map((act) => (
                    <div
                      key={act.skill}
                      className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-950">{act.skill}</span>
                        <EvidenceStateBadge state={act.gapState} />
                      </div>
                      <p className="text-xs text-slate-600">{act.whyItMatters}</p>
                      <p className="text-xs text-slate-800">
                        <strong>Suggested build:</strong> {act.concreteProjectIdea}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Skill-by-Skill Evidence Breakdown */}
      {analysis.noSkillsExtracted ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-3">
          <h2 className="text-base font-semibold text-slate-950">
            No explicit technical skills were extracted from this listing
          </h2>
          <p className="text-sm text-slate-600 max-w-xl mx-auto">
            EvidenceLens never invents job requirements when a posting omits specific technologies.
            Read the full job description or pick another engineering role with explicit skill
            requirements.
          </p>
          <div className="flex justify-center gap-2">
            <Link
              to={`/jobs/${encodeURIComponent(job.id)}`}
              state={{ job }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              Read Full Description
            </Link>
            <LinkButton to="/jobs" variant="primary" size="md">
              Browse Other Live Jobs
            </LinkButton>
          </div>
        </div>
      ) : (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-950">
            Skill-by-Skill Evidence Audit ({analysis.matches.length})
          </h2>

          {analysis.matches.map((match) => (
            <article
              key={match.skill}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-base font-semibold text-slate-950">{match.skill}</h3>
                  <EvidenceStateBadge state={match.state} />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/learning?skills=${encodeURIComponent(match.skill)}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Official Docs &amp; Videos</span>
                  </Link>

                  {match.state !== 'SUPPORTED' && (
                    <Link
                      to={`/evidence-submit?skill=${encodeURIComponent(
                        match.skill
                      )}&jobId=${encodeURIComponent(job.id)}`}
                      className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800 hover:bg-blue-100"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Submit Evidence</span>
                    </Link>
                  )}
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-700">{match.explanation}</p>

              {match.supportingQuotes.length > 0 && (
                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Matched Records from Your Evidence Profile
                  </p>
                  {match.supportingQuotes.map((q) => {
                    const safeLink =
                      q.evidenceUrl && isSafeHttpUrl(q.evidenceUrl) ? q.evidenceUrl : '';
                    return (
                      <div
                        key={q.evidenceId}
                        className="rounded-md border border-slate-200 bg-white p-3 space-y-1 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {q.projectName || q.skill}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {SOURCE_SECTION_LABELS[q.sourceSection as SourceSection] ||
                              q.sourceSection}{' '}
                            ·{' '}
                            {CONFIRMATION_STATUS_LABELS[
                              q.confirmationStatus as ConfirmationStatus
                            ] || q.confirmationStatus}
                          </span>
                        </div>
                        {q.evidenceText && (
                          <p className="text-slate-700 leading-relaxed">{q.evidenceText}</p>
                        )}
                        {safeLink && (
                          <a
                            href={safeLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                          >
                            <span>View linked artifact</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex items-start gap-2 text-xs text-slate-600 pt-1">
                {match.state === 'SUPPORTED' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <ArrowRight className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>
                  <strong className="text-slate-800">Next step:</strong> {match.recommendedNextStep}
                </span>
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}

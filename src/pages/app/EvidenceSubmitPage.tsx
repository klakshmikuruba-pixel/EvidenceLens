import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button, LinkButton } from '../../components/ui/Button';
import { EvidenceStateBadge, type EvidenceState } from '../../components/ui/EvidenceStateBadge';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { createManualEvidenceItem } from '../../lib/evidenceStore';
import {
  EVIDENCE_TYPE_LABELS,
  SOURCE_SECTION_LABELS,
  type EvidenceType,
  type SourceSection,
} from '../../lib/evidenceTypes';
import { assessSubmittedEvidence } from '../../lib/phase5Engine';
import {
  subscribeToCareerRoadmaps,
  updateRoadmapTaskInFirestore,
} from '../../lib/roadmapStore';
import type { StoredCareerRoadmap } from '../../lib/phase5Types';

export function EvidenceSubmitPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();

  const initialSkill = searchParams.get('skill') || '';
  const roadmapId = searchParams.get('roadmapId') || '';
  const taskId = searchParams.get('taskId') || '';
  const jobId = searchParams.get('jobId') || '';

  const [roadmaps, setRoadmaps] = useState<StoredCareerRoadmap[]>([]);

  const [skill, setSkill] = useState(initialSkill);
  const [projectName, setProjectName] = useState('');
  const [sourceSection, setSourceSection] = useState<SourceSection>('projects');
  const [evidenceType, setEvidenceType] = useState<EvidenceType>('project');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [evidenceText, setEvidenceText] = useState('');
  const [description, setDescription] = useState('');
  const [overrideState, setOverrideState] = useState<EvidenceState | 'auto'>('auto');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedRecord, setSubmittedRecord] = useState<{
    evidenceId: string;
    skill: string;
    finalState: EvidenceState;
    linkedTaskTitle: string | null;
  } | null>(null);

  useEffect(() => {
    if (!user?.uid || !roadmapId) return;
    return subscribeToCareerRoadmaps(
      user.uid,
      (items) => setRoadmaps(items),
      () => {}
    );
  }, [user?.uid, roadmapId]);

  const linkedRoadmapAndTask = useMemo(() => {
    if (!roadmapId || !taskId) return null;
    const rm = roadmaps.find((r) => r.id === roadmapId);
    if (!rm) return null;
    const task = rm.tasks.find((t) => t.id === taskId);
    if (!task) return null;
    return { roadmap: rm, task };
  }, [roadmaps, roadmapId, taskId]);

  const liveAssessment = useMemo(
    () =>
      assessSubmittedEvidence({
        skill,
        projectName,
        evidenceText,
        description,
        evidenceUrl,
        evidenceType,
      }),
    [skill, projectName, evidenceText, description, evidenceUrl, evidenceType]
  );

  const effectiveState: EvidenceState =
    overrideState === 'auto' ? liveAssessment.recommendedState : overrideState;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!user) return;

    setSubmitting(true);
    setSubmitError(null);
    setSubmittedRecord(null);

    try {
      const evidenceId = await createManualEvidenceItem(user.uid, {
        skill: skill.trim(),
        sourceSection,
        evidenceType,
        projectName: projectName.trim(),
        description: description.trim(),
        evidenceUrl: evidenceUrl.trim(),
        evidenceText: evidenceText.trim(),
        assessmentState: effectiveState,
        assessmentExplanation: liveAssessment.explanation,
        confirmationStatus: 'confirmed',
      });

      let linkedTaskTitle: string | null = null;
      if (linkedRoadmapAndTask) {
        await updateRoadmapTaskInFirestore({
          uid: user.uid,
          roadmap: linkedRoadmapAndTask.roadmap,
          taskId: linkedRoadmapAndTask.task.id,
          updates: {
            status: 'completed',
            linkedEvidenceId: evidenceId,
            evidenceUrl: evidenceUrl.trim(),
          },
        });
        linkedTaskTitle = linkedRoadmapAndTask.task.title;
      }

      setSubmittedRecord({
        evidenceId,
        skill: skill.trim(),
        finalState: effectiveState,
        linkedTaskTitle,
      });

      setProjectName('');
      setEvidenceUrl('');
      setEvidenceText('');
      setDescription('');
      setOverrideState('auto');
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Could not save evidence to Cloud Firestore.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <header className="space-y-2 border-b border-slate-200 pb-6">
        <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-600">
          <Link
            to={roadmapId ? '/roadmap' : jobId ? `/jobs/${encodeURIComponent(jobId)}/gaps` : '/evidence-profile'}
            className="inline-flex items-center gap-1 hover:text-slate-950"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {roadmapId
                ? 'Back to Career Roadmap'
                : jobId
                  ? 'Back to Job Skill Gaps'
                  : 'Back to Evidence Profile'}
            </span>
          </Link>
        </div>

        <p className="text-xs font-medium text-blue-700">
          Phase 5 · Submit New Evidence &amp; Reassess
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
          Submit Project or Artifact Evidence
        </h1>
        <p className="text-sm text-slate-600">
          Add real project work, repository links, or implementation details to strengthen a{' '}
          <span className="font-mono text-xs">CLAIMED_BUT_WEAK</span> or{' '}
          <span className="font-mono text-xs">ABSENT</span> skill. Saving writes directly to your
          Cloud Firestore Evidence Profile and updates job skill gap matching immediately.
        </p>
      </header>

      {linkedRoadmapAndTask && (
        <NoticeBanner variant="info" title="Linked to Roadmap Task">
          Submitting evidence here will also link the artifact to{' '}
          <strong>{linkedRoadmapAndTask.task.title}</strong> ({linkedRoadmapAndTask.roadmap.targetRole}
          ) and mark that task <strong>Completed</strong>.
        </NoticeBanner>
      )}

      {submitError && (
        <NoticeBanner variant="error" title="Could not save evidence">
          {submitError}
        </NoticeBanner>
      )}

      {submittedRecord && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 space-y-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-emerald-950">
                Evidence saved to Cloud Firestore for {submittedRecord.skill}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-900">
                <span>Recorded state:</span>
                <EvidenceStateBadge state={submittedRecord.finalState} />
                {submittedRecord.linkedTaskTitle && (
                  <span>· Linked &amp; completed roadmap task: {submittedRecord.linkedTaskTitle}</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {jobId && (
              <LinkButton
                to={`/jobs/${encodeURIComponent(jobId)}/gaps`}
                variant="primary"
                size="sm"
              >
                Re-check Job Skill Gaps
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </LinkButton>
            )}
            <LinkButton to="/evidence-profile" variant="secondary" size="sm">
              View Evidence Profile
            </LinkButton>
            <LinkButton to="/roadmap" variant="secondary" size="sm">
              Open Career Roadmap
            </LinkButton>
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="ev-skill" className="block text-xs font-semibold text-slate-800">
              Skill Demonstrated *
            </label>
            <input
              id="ev-skill"
              type="text"
              required
              maxLength={80}
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
              placeholder="e.g., Docker, PostgreSQL, React, Go"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="ev-project" className="block text-xs font-semibold text-slate-800">
              Project / Deliverable Name *
            </label>
            <input
              id="ev-project"
              type="text"
              required
              maxLength={120}
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="e.g., Multi-stage Dockerized Order API"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="ev-type" className="block text-xs font-semibold text-slate-800">
              Evidence Type
            </label>
            <select
              id="ev-type"
              value={evidenceType}
              onChange={(e) => setEvidenceType(e.target.value as EvidenceType)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {Object.entries(EVIDENCE_TYPE_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="ev-section" className="block text-xs font-semibold text-slate-800">
              Profile Section
            </label>
            <select
              id="ev-section"
              value={sourceSection}
              onChange={(e) => setSourceSection(e.target.value as SourceSection)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {Object.entries(SOURCE_SECTION_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="ev-url" className="block text-xs font-semibold text-slate-800">
            Verifiable Repository, Pull Request, or Demo URL (https://)
          </label>
          <input
            id="ev-url"
            type="url"
            maxLength={500}
            value={evidenceUrl}
            onChange={(e) => setEvidenceUrl(e.target.value)}
            placeholder="https://github.com/your-username/your-project"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
          <p className="text-[11px] text-slate-500">
            Only valid http:// or https:// links are accepted.
          </p>
        </div>

        <div className="space-y-1">
          <label htmlFor="ev-text" className="block text-xs font-semibold text-slate-800">
            Concrete Implementation Evidence *
          </label>
          <textarea
            id="ev-text"
            required
            rows={4}
            maxLength={1500}
            value={evidenceText}
            onChange={(e) => setEvidenceText(e.target.value)}
            placeholder="Describe specifically what you built, configured, tested, or benchmarked (e.g., Built a PostgreSQL-backed Express API with parameterized queries, composite indexes, and 14 passing integration tests)."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="ev-notes" className="block text-xs font-semibold text-slate-800">
            Additional Notes or Trade-offs (optional)
          </label>
          <textarea
            id="ev-notes"
            rows={2}
            maxLength={1500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Key design trade-offs, test results, or lessons learned."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        {/* Live Transparent Evidence Strength Assessment */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <span>Live Deterministic Reassessment</span>
            </div>
            <EvidenceStateBadge state={liveAssessment.recommendedState} />
          </div>

          <p className="text-xs text-slate-700">{liveAssessment.explanation}</p>

          {liveAssessment.suggestionsToStrengthen.length > 0 && (
            <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-600">
              {liveAssessment.suggestionsToStrengthen.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          )}

          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-3 text-xs">
            <label htmlFor="ev-override" className="font-medium text-slate-700">
              Final state to record:
            </label>
            <select
              id="ev-override"
              value={overrideState}
              onChange={(e) => setOverrideState(e.target.value as EvidenceState | 'auto')}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
            >
              <option value="auto">
                Use recommended ({liveAssessment.recommendedState})
              </option>
              <option value="SUPPORTED">SUPPORTED</option>
              <option value="CLAIMED_BUT_WEAK">CLAIMED_BUT_WEAK</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <LinkButton to="/evidence-profile" variant="secondary" size="md">
            Cancel
          </LinkButton>
          <Button type="submit" variant="primary" size="md" disabled={submitting}>
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <FileCheck2 className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{submitting ? 'Saving Evidence...' : 'Save Confirmed Evidence'}</span>
          </Button>
        </div>
      </form>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  FilePlus2,
  Loader2,
  PlayCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button, LinkButton } from '../../components/ui/Button';
import { EvidenceStateBadge } from '../../components/ui/EvidenceStateBadge';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { isSafeHttpUrl } from '../../lib/evidenceTypes';
import { fetchLearningResourcesApi } from '../../lib/phase5Api';
import {
  subscribeToCareerRoadmaps,
  updateRoadmapTaskInFirestore,
} from '../../lib/roadmapStore';
import type {
  RoadmapTaskStatus,
  SkillLearningBundle,
  StoredCareerRoadmap,
} from '../../lib/phase5Types';

export function RoadmapTaskDetailPage() {
  const { taskId = '' } = useParams<{ taskId: string }>();
  const [searchParams] = useSearchParams();
  const requestedRoadmapId = searchParams.get('roadmapId') || '';
  const { user } = useAuth();

  const [roadmaps, setRoadmaps] = useState<StoredCareerRoadmap[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [learningBundle, setLearningBundle] = useState<SkillLearningBundle | null>(null);
  const [resourcesLoading, setResourcesLoading] = useState(false);

  useEffect(() => {
    if (!user?.uid) return;
    setLoading(true);
    return subscribeToCareerRoadmaps(
      user.uid,
      (items) => {
        setRoadmaps(items);
        setLoading(false);
      },
      (err) => {
        setLoadError(err.message);
        setLoading(false);
      }
    );
  }, [user?.uid]);

  const match = useMemo(() => {
    for (const rm of roadmaps) {
      if (requestedRoadmapId && rm.id !== requestedRoadmapId) continue;
      const task = rm.tasks.find((t) => t.id === taskId);
      if (task) return { roadmap: rm, task };
    }
    for (const rm of roadmaps) {
      const task = rm.tasks.find((t) => t.id === taskId);
      if (task) return { roadmap: rm, task };
    }
    return null;
  }, [roadmaps, requestedRoadmapId, taskId]);

  useEffect(() => {
    if (!user || !match?.task.skill) return;
    let cancelled = false;
    setResourcesLoading(true);
    void user
      .getIdToken(false)
      .then((idToken) => fetchLearningResourcesApi(idToken, [match.task.skill]))
      .then((res) => {
        if (!cancelled) {
          setLearningBundle(res.bundles[0] ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) setLearningBundle(null);
      })
      .finally(() => {
        if (!cancelled) setResourcesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, match?.task.skill]);

  async function handleStatusUpdate(nextStatus: RoadmapTaskStatus) {
    if (!user || !match) return;
    setSavingStatus(true);
    setStatusError(null);
    setStatusMessage(null);
    try {
      await updateRoadmapTaskInFirestore({
        uid: user.uid,
        roadmap: match.roadmap,
        taskId: match.task.id,
        updates: { status: nextStatus },
      });
      setStatusMessage(`Task status saved as "${nextStatus.replace('_', ' ')}".`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to update task status.');
    } finally {
      setSavingStatus(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
        <span>Loading roadmap task details...</span>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="space-y-4">
        <Link
          to="/roadmap"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Career Roadmap</span>
        </Link>
        <NoticeBanner variant="error" title="Roadmap task not found">
          {loadError || 'This task does not exist in your saved Career Roadmaps.'}
        </NoticeBanner>
        <LinkButton to="/roadmap" variant="primary" size="md">
          Go to Career Roadmaps
        </LinkButton>
      </div>
    );
  }

  const { roadmap, task } = match;
  const safeSubmittedUrl =
    task.evidenceUrl && isSafeHttpUrl(task.evidenceUrl) ? task.evidenceUrl : '';

  return (
    <div className="space-y-6">
      <header className="space-y-3 border-b border-slate-200 pb-6">
        <Link
          to="/roadmap"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Career Roadmaps</span>
        </Link>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-slate-900 px-2 py-0.5 text-xs font-medium text-white">
                {task.skill}
              </span>
              <EvidenceStateBadge state={task.gapState} />
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Estimated ~{task.estimatedHours} hours
              </span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-950">{task.title}</h1>
            <p className="text-sm text-slate-600">
              Part of roadmap: <strong>{roadmap.targetRole}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant={task.status === 'todo' ? 'primary' : 'secondary'}
              size="sm"
              disabled={savingStatus}
              onClick={() => void handleStatusUpdate('todo')}
            >
              To Do
            </Button>
            <Button
              type="button"
              variant={task.status === 'in_progress' ? 'primary' : 'secondary'}
              size="sm"
              disabled={savingStatus}
              onClick={() => void handleStatusUpdate('in_progress')}
            >
              <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
              In Progress
            </Button>
            <Button
              type="button"
              variant={task.status === 'completed' ? 'primary' : 'secondary'}
              size="sm"
              disabled={savingStatus}
              onClick={() => void handleStatusUpdate('completed')}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Completed
            </Button>
          </div>
        </div>
      </header>

      {statusError && (
        <NoticeBanner variant="error" title="Update failed">
          {statusError}
        </NoticeBanner>
      )}
      {statusMessage && (
        <NoticeBanner variant="success" title="Updated">
          {statusMessage}
        </NoticeBanner>
      )}

      {/* Task Specification */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="space-y-1.5">
          <h2 className="text-base font-semibold text-slate-950">Why This Task Matters</h2>
          <p className="text-sm text-slate-700 leading-relaxed">{task.description}</p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Verifiable Deliverable
          </p>
          <p className="text-sm text-slate-900">{task.deliverable}</p>
        </div>

        {task.acceptanceCriteria.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-950">Acceptance Criteria</h3>
            <ul className="space-y-2">
              {task.acceptanceCriteria.map((criterion) => (
                <li
                  key={criterion}
                  className="flex items-start gap-2.5 text-sm text-slate-700"
                >
                  <CheckCircle2
                    className="h-4 w-4 text-blue-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{criterion}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="text-xs text-slate-600">
            {task.linkedEvidenceId ? (
              <span className="inline-flex items-center gap-2 text-emerald-800 font-medium">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Evidence submitted and linked to your Evidence Profile.
                {safeSubmittedUrl && (
                  <a
                    href={safeSubmittedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline text-blue-700"
                  >
                    Open Artifact
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </span>
            ) : (
              <span>
                Finished building? Submit your project summary and repository link to reassess{' '}
                <strong>{task.skill}</strong> in your Evidence Profile.
              </span>
            )}
          </div>

          <Link
            to={`/evidence-submit?roadmapId=${encodeURIComponent(
              roadmap.id
            )}&taskId=${encodeURIComponent(task.id)}&skill=${encodeURIComponent(task.skill)}${
              task.jobId ? `&jobId=${encodeURIComponent(task.jobId)}` : ''
            }`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors"
          >
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            <span>
              {task.linkedEvidenceId ? 'Submit Additional Evidence' : 'Submit Evidence for This Task'}
            </span>
          </Link>
        </div>
      </section>

      {/* Connected Verified Learning Resources for this Task's Skill */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-slate-950">
              Verified Resources for {task.skill}
            </h2>
            <p className="text-xs text-slate-600">
              Official documentation and connected YouTube tutorials for this exact skill.
            </p>
          </div>
          <Link
            to={`/learning?skills=${encodeURIComponent(task.skill)}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Full Learning Hub</span>
          </Link>
        </div>

        {resourcesLoading ? (
          <div className="flex items-center gap-2 text-xs text-slate-600 py-3">
            <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
            <span>Loading verified documentation and tutorials...</span>
          </div>
        ) : learningBundle ? (
          <div className="space-y-4">
            {learningBundle.officialResources.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {learningBundle.officialResources
                  .filter((res) => isSafeHttpUrl(res.url))
                  .map((res) => (
                    <a
                      key={res.id}
                      href={res.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg border border-slate-200 p-4 hover:border-blue-300 hover:bg-blue-50/20 transition-colors space-y-1 block"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-blue-700">{res.provider}</span>
                        <ExternalLink className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      </div>
                      <p className="text-sm font-semibold text-slate-950">{res.title}</p>
                      <p className="text-xs text-slate-600">{res.description}</p>
                    </a>
                  ))}
              </div>
            ) : (
              <p className="text-xs text-slate-600">
                No pre-catalogued documentation link is stored for &ldquo;{task.skill}&rdquo; yet.
              </p>
            )}

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
              <span>{learningBundle.youtubeNotice}</span>
              {isSafeHttpUrl(learningBundle.youtubeSearchFallbackUrl) && (
                <a
                  href={learningBundle.youtubeSearchFallbackUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                >
                  <span>Search YouTube for {task.skill}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

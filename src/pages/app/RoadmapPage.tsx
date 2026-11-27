import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  FilePlus2,
  Loader2,
  PlayCircle,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button, LinkButton } from '../../components/ui/Button';
import { EvidenceStateBadge } from '../../components/ui/EvidenceStateBadge';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { formatFirestoreTimestamp, subscribeToUserEvidence } from '../../lib/evidenceStore';
import type { StoredEvidenceItem } from '../../lib/evidenceTypes';
import type { StoredSavedJob } from '../../lib/jobTypes';
import { subscribeToSavedJobs } from '../../lib/savedJobsStore';
import { generateRoadmapApi } from '../../lib/phase5Api';
import {
  createCareerRoadmap,
  deleteCareerRoadmap,
  subscribeToCareerRoadmaps,
  updateRoadmapTaskInFirestore,
} from '../../lib/roadmapStore';
import type { RoadmapTask, RoadmapTaskStatus, StoredCareerRoadmap } from '../../lib/phase5Types';

const STATUS_LABELS: Record<RoadmapTaskStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  completed: 'Completed',
};

export function RoadmapPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navState = location.state as {
    justCreatedRoadmapId?: string;
    aiNotice?: string;
  } | null;

  const [roadmaps, setRoadmaps] = useState<StoredCareerRoadmap[]>([]);
  const [savedJobs, setSavedJobs] = useState<StoredSavedJob[]>([]);
  const [evidenceItems, setEvidenceItems] = useState<StoredEvidenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedSavedJobId, setSelectedSavedJobId] = useState('');
  const [generating, setGenerating] = useState(false);
  const [updatingTaskKey, setUpdatingTaskKey] = useState<string | null>(null);
  const [deletingRoadmapId, setDeletingRoadmapId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(
    navState?.justCreatedRoadmapId
      ? navState.aiNotice || 'Career roadmap created and saved to Cloud Firestore.'
      : null
  );
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    setLoading(true);
    setLoadError(null);

    const unsubRoadmaps = subscribeToCareerRoadmaps(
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

    const unsubSaved = subscribeToSavedJobs(
      user.uid,
      (items) => {
        setSavedJobs(items);
        if (items.length > 0 && !selectedSavedJobId) {
          setSelectedSavedJobId(items[0].id);
        }
      },
      () => {}
    );

    const unsubEvidence = subscribeToUserEvidence(
      user.uid,
      (items) => setEvidenceItems(items),
      () => {}
    );

    return () => {
      unsubRoadmaps();
      unsubSaved();
      unsubEvidence();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  const totals = useMemo(() => {
    let totalTasks = 0;
    let completedTasks = 0;
    let evidenceLinked = 0;
    for (const rm of roadmaps) {
      totalTasks += rm.totalTaskCount || rm.tasks.length;
      completedTasks += rm.completedTaskCount || 0;
      for (const t of rm.tasks) {
        if (t.linkedEvidenceId) evidenceLinked += 1;
      }
    }
    return { totalTasks, completedTasks, evidenceLinked };
  }, [roadmaps]);

  async function handleGenerateFromSavedJob() {
    if (!user || !selectedSavedJobId) return;
    const saved = savedJobs.find((j) => j.id === selectedSavedJobId);
    if (!saved) return;

    setGenerating(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const idToken = await user.getIdToken(false);
      const generated = await generateRoadmapApi(idToken, {
        job: {
          id: saved.id,
          title: saved.title,
          company: saved.company,
          location: saved.location,
          sourceName: saved.sourceName || saved.provider,
          retrievedAt: saved.retrievedAt,
          requiredSkills: saved.requiredSkills || [],
        },
        evidenceItems,
        useAi: false,
      });

      await createCareerRoadmap({
        uid: user.uid,
        targetRole: generated.targetRole,
        targetJobIds: generated.targetJobIds,
        tasks: generated.tasks,
      });

      setActionMessage(
        `Created roadmap for "${saved.title}" at ${saved.company} with ${generated.tasks.length} gap-grounded task(s).`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to generate roadmap.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleTaskStatusChange(
    roadmap: StoredCareerRoadmap,
    task: RoadmapTask,
    nextStatus: RoadmapTaskStatus
  ) {
    if (!user) return;
    const key = `${roadmap.id}:${task.id}`;
    setUpdatingTaskKey(key);
    setActionError(null);
    setActionMessage(null);
    try {
      await updateRoadmapTaskInFirestore({
        uid: user.uid,
        roadmap,
        taskId: task.id,
        updates: { status: nextStatus },
      });
      setActionMessage(`Updated "${task.skill}" task to ${STATUS_LABELS[nextStatus]}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update task status.');
    } finally {
      setUpdatingTaskKey(null);
    }
  }

  async function handleDeleteRoadmap(roadmap: StoredCareerRoadmap) {
    if (!user) return;
    setDeletingRoadmapId(roadmap.id);
    setActionError(null);
    setActionMessage(null);
    try {
      await deleteCareerRoadmap(user.uid, roadmap.id);
      setActionMessage(`Deleted roadmap "${roadmap.targetRole}".`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete roadmap.');
    } finally {
      setDeletingRoadmapId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-blue-700">Phase 5 · Career Roadmap</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Career Roadmaps ({roadmaps.length})
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Every roadmap is built strictly from real gaps between a real job listing and your
            Evidence Profile, persisted in Cloud Firestore under{' '}
            <span className="font-mono text-xs">users/{user?.uid}/roadmaps</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LinkButton to="/jobs" variant="secondary" size="md">
            Pick a Live Job
          </LinkButton>
          <LinkButton to="/evidence-submit" variant="primary" size="md">
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            Submit Evidence
          </LinkButton>
        </div>
      </header>

      {loadError && (
        <NoticeBanner variant="error" title="Could not read roadmaps from Firestore">
          {loadError}
        </NoticeBanner>
      )}
      {actionError && (
        <NoticeBanner variant="error" title="Action failed">
          {actionError}
        </NoticeBanner>
      )}
      {actionMessage && (
        <NoticeBanner variant="success" title="Roadmap updated">
          {actionMessage}
        </NoticeBanner>
      )}

      {/* Factual progress counters */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Active Roadmaps</p>
          <p className="text-2xl font-bold text-slate-950">{roadmaps.length}</p>
          <p className="text-xs text-slate-600">Stored privately in Firestore</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Tasks Completed</p>
          <p className="text-2xl font-bold text-slate-950">
            {totals.completedTasks} / {totals.totalTasks}
          </p>
          <p className="text-xs text-slate-600">Across your real gap tasks</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Tasks Backed by New Evidence</p>
          <p className="text-2xl font-bold text-slate-950">{totals.evidenceLinked}</p>
          <p className="text-xs text-slate-600">Linked to Evidence Profile records</p>
        </div>
      </section>

      {/* Quick Create from Saved Jobs */}
      {savedJobs.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-slate-950">
              Generate Roadmap from a Saved Job
            </h2>
            <p className="text-xs text-slate-600">
              Compares your saved job&apos;s extracted skills against your live Evidence Profile and
              creates tasks only for <span className="font-mono">CLAIMED_BUT_WEAK</span> and{' '}
              <span className="font-mono">ABSENT</span> skills.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <select
              aria-label="Select saved job for roadmap"
              value={selectedSavedJobId}
              onChange={(e) => setSelectedSavedJobId(e.target.value)}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {savedJobs.map((sj) => (
                <option key={sj.id} value={sj.id}>
                  {sj.title} — {sj.company} ({sj.requiredSkills?.length || 0} skills)
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={generating || !selectedSavedJobId}
              onClick={() => void handleGenerateFromSavedJob()}
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Compass className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{generating ? 'Generating...' : 'Generate Roadmap'}</span>
            </Button>
          </div>
        </section>
      )}

      {/* Roadmaps List */}
      {loading ? (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
          <span>Loading your Career Roadmaps from Cloud Firestore...</span>
        </div>
      ) : roadmaps.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-4">
          <div className="space-y-1 max-w-lg mx-auto">
            <h2 className="text-base font-semibold text-slate-950">No career roadmaps yet</h2>
            <p className="text-sm text-slate-600">
              Select a real opening in Find Jobs or Saved Jobs, review your Evidence-Based Skill
              Gaps, and generate a practical build roadmap tailored to those exact gaps.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <LinkButton to="/jobs" variant="primary" size="md">
              Browse Live Jobs
            </LinkButton>
            <LinkButton to="/saved-jobs" variant="secondary" size="md">
              View Saved Jobs
            </LinkButton>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {roadmaps.map((roadmap) => {
            const primaryJobId = roadmap.targetJobIds?.[0] || '';
            const roadmapSkills = Array.from(new Set(roadmap.tasks.map((t) => t.skill)));
            return (
              <section
                key={roadmap.id}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-slate-100 pb-4">
                  <div className="space-y-1">
                    <h2 className="text-lg font-semibold text-slate-950">{roadmap.targetRole}</h2>
                    <p className="text-xs text-slate-500">
                      {roadmap.completedTaskCount} of {roadmap.totalTaskCount} tasks completed ·
                      Updated {formatFirestoreTimestamp(roadmap.updatedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {primaryJobId && (
                      <Link
                        to={`/jobs/${encodeURIComponent(primaryJobId)}/gaps`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <span>Re-check Job Gaps</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    )}
                    {roadmapSkills.length > 0 && (
                      <Link
                        to={`/learning?skills=${encodeURIComponent(
                          roadmapSkills.slice(0, 6).join(',')
                        )}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Learning Resources</span>
                      </Link>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={deletingRoadmapId === roadmap.id}
                      onClick={() => void handleDeleteRoadmap(roadmap)}
                      aria-label={`Delete roadmap ${roadmap.targetRole}`}
                    >
                      {deletingRoadmapId === roadmap.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-red-700" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                      )}
                      <span className="text-red-700">Delete</span>
                    </Button>
                  </div>
                </div>

                <div className="space-y-3">
                  {roadmap.tasks.map((task) => {
                    const isBusy = updatingTaskKey === `${roadmap.id}:${task.id}`;
                    const nextToggleStatus: RoadmapTaskStatus =
                      task.status === 'completed' ? 'todo' : 'completed';

                    return (
                      <article
                        key={task.id}
                        className={`rounded-lg border p-4 space-y-2.5 transition-colors ${
                          task.status === 'completed'
                            ? 'border-emerald-200 bg-emerald-50/30'
                            : 'border-slate-200 bg-slate-50/50'
                        }`}
                      >
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white">
                                {task.skill}
                              </span>
                              <EvidenceStateBadge state={task.gapState} />
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                                <Clock className="h-3 w-3" aria-hidden="true" />~{task.estimatedHours}h
                              </span>
                              {task.linkedEvidenceId && (
                                <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                                  Evidence Submitted
                                </span>
                              )}
                            </div>

                            <Link
                              to={`/roadmap/${encodeURIComponent(task.id)}?roadmapId=${encodeURIComponent(
                                roadmap.id
                              )}`}
                              className="block text-sm font-semibold text-slate-950 hover:text-blue-700 hover:underline"
                            >
                              {task.title}
                            </Link>

                            <p className="text-xs text-slate-600 leading-relaxed">
                              <strong>Deliverable:</strong> {task.deliverable}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <Button
                              type="button"
                              variant={task.status === 'in_progress' ? 'primary' : 'ghost'}
                              size="sm"
                              disabled={isBusy}
                              onClick={() =>
                                void handleTaskStatusChange(
                                  roadmap,
                                  task,
                                  task.status === 'in_progress' ? 'todo' : 'in_progress'
                                )
                              }
                            >
                              <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>In Progress</span>
                            </Button>

                            <Button
                              type="button"
                              variant={task.status === 'completed' ? 'secondary' : 'secondary'}
                              size="sm"
                              disabled={isBusy}
                              onClick={() =>
                                void handleTaskStatusChange(roadmap, task, nextToggleStatus)
                              }
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : task.status === 'completed' ? (
                                <CheckCircle2
                                  className="h-3.5 w-3.5 text-emerald-700"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Circle className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                              )}
                              <span>
                                {task.status === 'completed' ? 'Completed' : 'Mark Complete'}
                              </span>
                            </Button>

                            <Link
                              to={`/evidence-submit?roadmapId=${encodeURIComponent(
                                roadmap.id
                              )}&taskId=${encodeURIComponent(task.id)}&skill=${encodeURIComponent(
                                task.skill
                              )}${
                                task.jobId ? `&jobId=${encodeURIComponent(task.jobId)}` : ''
                              }`}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 transition-colors"
                            >
                              <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{task.linkedEvidenceId ? 'Add More Evidence' : 'Submit Evidence'}</span>
                            </Link>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

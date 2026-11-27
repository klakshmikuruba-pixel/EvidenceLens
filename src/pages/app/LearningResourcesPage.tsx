import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  Youtube,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { isSafeHttpUrl } from '../../lib/evidenceTypes';
import { formatTimestampReadable } from '../../lib/jobTypes';
import { fetchLearningResourcesApi } from '../../lib/phase5Api';
import { subscribeToCareerRoadmaps } from '../../lib/roadmapStore';
import { subscribeToSavedJobs } from '../../lib/savedJobsStore';
import type { LearningResourcesResponse, StoredCareerRoadmap } from '../../lib/phase5Types';
import type { StoredSavedJob } from '../../lib/jobTypes';

const RESOURCE_TYPE_LABELS: Record<string, string> = {
  official_docs: 'Official Docs',
  interactive_tutorial: 'Interactive Tutorial',
  open_course: 'Free Open Course',
  reference_guide: 'Reference Guide',
};

export function LearningResourcesPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('skills') || searchParams.get('skill') || '';

  const [skillsInput, setSkillsInput] = useState(initialQuery);
  const [roadmaps, setRoadmaps] = useState<StoredCareerRoadmap[]>([]);
  const [savedJobs, setSavedJobs] = useState<StoredSavedJob[]>([]);
  const [data, setData] = useState<LearningResourcesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    const unsubRm = subscribeToCareerRoadmaps(
      user.uid,
      (items) => setRoadmaps(items),
      () => {}
    );
    const unsubSaved = subscribeToSavedJobs(
      user.uid,
      (items) => setSavedJobs(items),
      () => {}
    );
    return () => {
      unsubRm();
      unsubSaved();
    };
  }, [user?.uid]);

  // Real skills pulled strictly from the user's active roadmaps and saved jobs (zero invented defaults)
  const personalGapSkills = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const rm of roadmaps) {
      for (const task of rm.tasks) {
        if (task.status === 'completed') continue;
        const key = task.skill.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          list.push(task.skill);
        }
      }
    }
    for (const sj of savedJobs) {
      for (const sk of sj.requiredSkills || []) {
        const key = sk.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          list.push(sk);
        }
      }
    }
    return list.slice(0, 12);
  }, [roadmaps, savedJobs]);

  const loadResources = useCallback(
    async (rawCommaSkills: string, forceRefresh = false) => {
      if (!user) return;
      const parsed = rawCommaSkills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10);
      if (parsed.length === 0) return;

      setLoading(true);
      setErrorMessage(null);
      try {
        const idToken = await user.getIdToken(false);
        const res = await fetchLearningResourcesApi(idToken, parsed, forceRefresh);
        setData(res);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load learning resources right now.'
        );
      } finally {
        setLoading(false);
      }
    },
    [user]
  );

  // Auto-load when URL query specifies skills OR once personal gap skills load if no query was given
  useEffect(() => {
    if (!user) return;
    if (initialQuery.trim()) {
      void loadResources(initialQuery);
    } else if (personalGapSkills.length > 0 && !data && !skillsInput.trim()) {
      const top = personalGapSkills.slice(0, 4).join(', ');
      setSkillsInput(top);
      void loadResources(top);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, initialQuery, personalGapSkills.length]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const cleaned = skillsInput.trim();
    if (!cleaned) return;
    setSearchParams({ skills: cleaned });
    void loadResources(cleaned);
  }

  function handleSelectSkillChip(skill: string) {
    setSkillsInput(skill);
    setSearchParams({ skills: skill });
    void loadResources(skill);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-blue-700">Phase 5 · Learning Resources</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Official Documentation &amp; Video Resources
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Real official documentation, open university courses, and server-side YouTube Data API
            v3 tutorials matched directly to your job skill gaps. Zero fake courses or invented
            video links.
          </p>
        </div>

        {data && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={loading}
            onClick={() => void loadResources(skillsInput, true)}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </Button>
        )}
      </header>

      {/* Search Form */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1">
            <label htmlFor="learn-skills" className="block text-xs font-semibold text-slate-800">
              Skills to study (comma-separated, up to 10)
            </label>
            <input
              id="learn-skills"
              type="text"
              value={skillsInput}
              onChange={(e) => setSkillsInput(e.target.value)}
              placeholder="e.g., PostgreSQL, Docker, React, Go, System Design"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <Button type="submit" variant="primary" size="md" disabled={loading || !skillsInput.trim()}>
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>Find Real Resources</span>
          </Button>
        </form>

        {personalGapSkills.length > 0 && (
          <div className="space-y-1.5 border-t border-slate-100 pt-3">
            <p className="text-[11px] font-medium text-slate-500">
              From your active roadmaps &amp; saved jobs:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {personalGapSkills.map((sk) => (
                <button
                  key={sk}
                  type="button"
                  onClick={() => handleSelectSkillChip(sk)}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 transition-colors cursor-pointer"
                >
                  {sk}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {data && !data.youtubeConfigured && (
        <NoticeBanner variant="info" title="YouTube Data API v3 is optional and not yet configured">
          Official documentation and free open-curriculum links work immediately below. To also load
          live embedded YouTube tutorial metadata directly inside EvidenceLens, add{' '}
          <span className="font-mono">YOUTUBE_API_KEY</span> in{' '}
          <strong>AI Studio → Settings → Secrets</strong> (server-side only). Until configured,
          EvidenceLens never invents video titles or IDs and provides direct YouTube search links
          instead.
        </NoticeBanner>
      )}

      {errorMessage && (
        <NoticeBanner variant="error" title="Could not load learning resources">
          {errorMessage}
        </NoticeBanner>
      )}

      {loading ? (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
          <span>Fetching verified documentation and live tutorial listings...</span>
        </div>
      ) : !data ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-2">
          <BookOpen className="h-6 w-6 text-slate-400 mx-auto" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-950">
            Enter a skill or select a roadmap gap to load real resources
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Try searching skills like Python, PostgreSQL, React, Docker, Kubernetes, Go, or System
            Design.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {data.bundles.map((bundle) => (
            <section
              key={bundle.skill}
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="text-lg font-semibold text-slate-950">{bundle.skill}</h2>
                <span className="text-[11px] text-slate-500">
                  Retrieved {formatTimestampReadable(bundle.retrievedAt)}
                </span>
              </div>

              {/* Official Documentation & Open Courses */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Official Documentation &amp; Free Curricula ({bundle.officialResources.length})
                </h3>
                {bundle.officialResources.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                    No verified canonical documentation URL is currently catalogued for &ldquo;
                    {bundle.skill}&rdquo; (EvidenceLens never invents unverified course links).
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {bundle.officialResources
                      .filter((res) => isSafeHttpUrl(res.url))
                      .map((res) => (
                        <a
                          key={res.id}
                          href={res.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-slate-200 p-4 hover:border-blue-300 hover:bg-blue-50/20 transition-colors space-y-1.5 block"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-blue-700">
                              {res.provider}
                            </span>
                            <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                              {RESOURCE_TYPE_LABELS[res.resourceType] || res.resourceType}
                              {res.free ? ' · Free' : ''}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-slate-950 flex items-center gap-1.5">
                            <span>{res.title}</span>
                            <ExternalLink className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                          </p>
                          <p className="text-xs text-slate-600 leading-relaxed">{res.description}</p>
                        </a>
                      ))}
                  </div>
                )}
              </div>

              {/* YouTube Data API v3 Section */}
              <div className="space-y-2.5 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <Youtube className="h-4 w-4 text-red-600" aria-hidden="true" />
                    <span>YouTube Tutorials</span>
                  </h3>
                  {isSafeHttpUrl(bundle.youtubeSearchFallbackUrl) && (
                    <a
                      href={bundle.youtubeSearchFallbackUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                    >
                      <span>Search YouTube for {bundle.skill}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>

                {bundle.youtubeStatus === 'ok' && bundle.youtubeVideos.length > 0 ? (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {bundle.youtubeVideos
                      .filter((vid) => isSafeHttpUrl(vid.url))
                      .map((vid) => (
                        <a
                          key={vid.videoId}
                          href={vid.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-slate-200 p-3.5 hover:border-blue-300 hover:bg-blue-50/20 transition-colors space-y-1.5 block"
                        >
                          <p className="text-sm font-semibold text-slate-950 line-clamp-2">
                            {vid.title}
                          </p>
                          <p className="text-xs font-medium text-slate-600">
                            {vid.channelTitle}
                            {vid.publishedAt
                              ? ` · ${formatTimestampReadable(vid.publishedAt)}`
                              : ''}
                          </p>
                          {vid.description && (
                            <p className="text-xs text-slate-500 line-clamp-2">{vid.description}</p>
                          )}
                        </a>
                      ))}
                  </div>
                ) : (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                    {bundle.youtubeNotice}
                  </p>
                )}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

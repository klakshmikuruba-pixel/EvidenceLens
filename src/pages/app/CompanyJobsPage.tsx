import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { JobCard } from '../../components/jobs/JobCard';
import { JobMetricsBar } from '../../components/jobs/JobMetricsBar';
import { isSafeHttpUrl } from '../../lib/evidenceTypes';
import { fetchCompanyJobsApi } from '../../lib/jobsApi';
import {
  removeSavedJobFromFirestore,
  saveJobToFirestore,
  subscribeToSavedJobs,
} from '../../lib/savedJobsStore';
import type {
  CompanyJobsResponse,
  ExperienceLevelFilter,
  JobSortOption,
  JobTypeFilter,
  NormalizedJob,
  StoredSavedJob,
} from '../../lib/jobTypes';

export function CompanyJobsPage() {
  const { companyId = '' } = useParams<{ companyId: string }>();
  const { user } = useAuth();

  const [q, setQ] = useState('');
  const [location, setLocation] = useState('');
  const [jobType, setJobType] = useState<JobTypeFilter>('');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevelFilter>('');
  const [skills, setSkills] = useState('');
  const [sort, setSort] = useState<JobSortOption>('relevance');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<CompanyJobsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [savedJobs, setSavedJobs] = useState<StoredSavedJob[]>([]);
  const [savingJobId, setSavingJobId] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const savedIdSet = useMemo(() => new Set(savedJobs.map((j) => j.id)), [savedJobs]);

  useEffect(() => {
    if (!user?.uid) return;
    return subscribeToSavedJobs(
      user.uid,
      (items) => setSavedJobs(items),
      () => {
        // Handled on SavedJobsPage
      }
    );
  }, [user?.uid]);

  const loadJobs = useCallback(
    async (targetPage: number, forceRefresh = false) => {
      if (!user || !companyId) return;
      setLoading(true);
      setErrorMessage(null);
      try {
        const idToken = await user.getIdToken(false);
        const res = await fetchCompanyJobsApi(idToken, companyId, {
          q,
          location,
          jobType,
          experienceLevel,
          skills,
          sort,
          page: targetPage,
          pageSize: 20,
          refresh: forceRefresh,
        });
        setData(res);
        setPage(res.metrics.page);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load live jobs for this company.'
        );
      } finally {
        setLoading(false);
      }
    },
    [user, companyId, q, location, jobType, experienceLevel, skills, sort]
  );

  useEffect(() => {
    if (!user || !companyId) return;
    void loadJobs(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, companyId]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void loadJobs(1);
  }

  async function handleToggleSave(job: NormalizedJob) {
    if (!user) return;
    setSavingJobId(job.id);
    setSaveError(null);
    setSaveFeedback(null);
    try {
      if (savedIdSet.has(job.id)) {
        await removeSavedJobFromFirestore(user.uid, job.id);
        setSaveFeedback(`Removed "${job.title}" from Saved Jobs.`);
      } else {
        await saveJobToFirestore(user.uid, job);
        setSaveFeedback(`Saved "${job.title}" to your Saved Jobs.`);
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to update Saved Jobs.');
    } finally {
      setSavingJobId(null);
    }
  }

  const companyName = data?.company.name || companyId.replace(/-/g, ' ');
  const safeBoardUrl =
    data?.company.boardUrl && isSafeHttpUrl(data.company.boardUrl) ? data.company.boardUrl : '';

  return (
    <div className="space-y-6">
      <div className="space-y-3 border-b border-slate-200 pb-6">
        <Link
          to="/companies"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Companies</span>
        </Link>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-medium text-blue-700">
              {data?.company.directBoard
                ? `Direct Company Board · ${data.company.sourceName}`
                : 'Company Live Openings'}
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl capitalize">
              {companyName}
            </h1>
            <p className="text-sm text-slate-600">
              Live openings retrieved directly from connected APIs. Filter by role, location, level,
              or required skills.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={loading}
              onClick={() => void loadJobs(page, true)}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh Live
            </Button>
            {safeBoardUrl && (
              <a
                href={safeBoardUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                <span>Official Careers Page</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Company-specific filters */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="space-y-1 lg:col-span-2">
            <label htmlFor="comp-q" className="block text-xs font-semibold text-slate-800">
              Role or keyword
            </label>
            <input
              id="comp-q"
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="e.g., Software Engineer, Backend, Intern"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="comp-location" className="block text-xs font-semibold text-slate-800">
              Location
            </label>
            <input
              id="comp-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., India, Bengaluru, Remote"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="comp-exp" className="block text-xs font-semibold text-slate-800">
              Level
            </label>
            <select
              id="comp-exp"
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevelFilter)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="">Any level</option>
              <option value="internship">Internship</option>
              <option value="entry_level">Entry level / Fresher</option>
              <option value="mid_level">Mid level</option>
              <option value="senior">Senior / Staff</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="comp-skills" className="block text-xs font-semibold text-slate-800">
              Skills
            </label>
            <input
              id="comp-skills"
              type="text"
              value={skills}
              onChange={(e) => setSkills(e.target.value)}
              placeholder="e.g., Go, React, SQL"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-1">
              <label htmlFor="comp-sort" className="block text-xs font-semibold text-slate-800">
                Sort
              </label>
              <select
                id="comp-sort"
                value={sort}
                onChange={(e) => setSort(e.target.value as JobSortOption)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
              >
                <option value="relevance">Relevance</option>
                <option value="newest">Newest</option>
              </select>
            </div>
            <Button type="submit" variant="primary" size="md" disabled={loading}>
              <Search className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Filter jobs</span>
            </Button>
          </div>

          <div className="sm:col-span-2 lg:col-span-6 flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label htmlFor="comp-type" className="font-medium text-slate-700">
                Job type:
              </label>
              <select
                id="comp-type"
                value={jobType}
                onChange={(e) => setJobType(e.target.value as JobTypeFilter)}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
              >
                <option value="">All types</option>
                <option value="internship">Internship</option>
                <option value="full_time">Full-time</option>
                <option value="contract">Contract</option>
                <option value="part_time">Part-time</option>
              </select>
            </div>

            {(q || location || jobType || experienceLevel || skills || sort !== 'relevance') && (
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setQ('');
                  setLocation('');
                  setJobType('');
                  setExperienceLevel('');
                  setSkills('');
                  setSort('relevance');
                  if (!user || !companyId) return;
                  setLoading(true);
                  setErrorMessage(null);
                  void user
                    .getIdToken(false)
                    .then((idToken) =>
                      fetchCompanyJobsApi(idToken, companyId, {
                        page: 1,
                        pageSize: 20,
                      })
                    )
                    .then((res) => {
                      setData(res);
                      setPage(res.metrics.page);
                    })
                    .catch((err) => {
                      setErrorMessage(
                        err instanceof Error
                          ? err.message
                          : 'Unable to load live jobs for this company.'
                      );
                    })
                    .finally(() => setLoading(false));
                }}
                className="text-xs font-medium text-blue-700 hover:underline disabled:opacity-50"
              >
                Clear filters
              </button>
            )}
          </div>
        </form>
      </section>

      {errorMessage && (
        <NoticeBanner variant="error" title="Could not fetch company openings">
          {errorMessage}
        </NoticeBanner>
      )}

      {saveError && (
        <NoticeBanner variant="error" title="Could not update Saved Jobs">
          {saveError}
        </NoticeBanner>
      )}

      {saveFeedback && (
        <NoticeBanner variant="success" title="Saved Jobs updated">
          {saveFeedback}
        </NoticeBanner>
      )}

      {data && (
        <JobMetricsBar
          metrics={data.metrics}
          providers={data.providers}
          retrievedAt={data.retrievedAt}
        />
      )}

      {loading && !data ? (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
          <span>Loading live openings for {companyName}...</span>
        </div>
      ) : data && data.jobs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-2">
          <h2 className="text-base font-semibold text-slate-950">
            No live openings matched these filters at {companyName}
          </h2>
          <p className="text-sm text-slate-600">
            Try clearing your location or skill filter to view all live roles currently listed by{' '}
            {companyName}.
          </p>
        </div>
      ) : data ? (
        <div className="space-y-4">
          <div className="space-y-3">
            {data.jobs.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                isSaved={savedIdSet.has(job.id)}
                saving={savingJobId === job.id}
                onToggleSave={(target) => void handleToggleSave(target)}
              />
            ))}
          </div>

          {data.metrics.totalPages > 1 && (
            <nav
              aria-label="Company job pagination"
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3"
            >
              <p className="text-xs text-slate-600">
                Page <strong>{data.metrics.page}</strong> of{' '}
                <strong>{data.metrics.totalPages}</strong>
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={loading || data.metrics.page <= 1}
                  onClick={() => void loadJobs(data.metrics.page - 1)}
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={loading || data.metrics.page >= data.metrics.totalPages}
                  onClick={() => void loadJobs(data.metrics.page + 1)}
                >
                  Next
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </nav>
          )}
        </div>
      ) : null}
    </div>
  );
}

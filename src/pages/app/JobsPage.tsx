import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Building2,
  Loader2,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button, LinkButton } from '../../components/ui/Button';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { JobCard } from '../../components/jobs/JobCard';
import { JobMetricsBar } from '../../components/jobs/JobMetricsBar';
import { fetchJobProvidersSummary, searchJobsApi } from '../../lib/jobsApi';
import {
  removeSavedJobFromFirestore,
  saveJobToFirestore,
  subscribeToSavedJobs,
} from '../../lib/savedJobsStore';
import type {
  ExperienceLevelFilter,
  JobProvidersSummary,
  JobSearchResponse,
  JobSortOption,
  JobTypeFilter,
  NormalizedJob,
  ProviderScopeFilter,
  StoredSavedJob,
} from '../../lib/jobTypes';

const QUICK_LOCATIONS = ['India', 'Bengaluru', 'Remote', 'Hyderabad', 'Pune'];

export function JobsPage() {
  const { user, profile } = useAuth();

  const [q, setQ] = useState('');
  const [company, setCompany] = useState('');
  const [location, setLocation] = useState('');
  const [jobType, setJobType] = useState<JobTypeFilter>('');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevelFilter>('');
  const [skills, setSkills] = useState('');
  const [provider, setProvider] = useState<ProviderScopeFilter>('all');
  const [sort, setSort] = useState<JobSortOption>('relevance');
  const [page, setPage] = useState(1);

  const [providersSummary, setProvidersSummary] = useState<JobProvidersSummary | null>(null);
  const [result, setResult] = useState<JobSearchResponse | null>(null);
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
        // Non-blocking in search view; SavedJobsPage surfaces full subscription errors.
      }
    );
  }, [user?.uid]);

  useEffect(() => {
    if (!user) return;
    void user
      .getIdToken(false)
      .then((token) => fetchJobProvidersSummary(token))
      .then(setProvidersSummary)
      .catch(() => {
        // Non-blocking
      });
  }, [user]);

  const runSearch = useCallback(
    async (opts: {
      targetPage: number;
      forceRefresh?: boolean;
      overrideLocation?: string;
      overrideProvider?: ProviderScopeFilter;
      overrideSort?: JobSortOption;
    }) => {
      if (!user) return;
      setLoading(true);
      setErrorMessage(null);
      try {
        const idToken = await user.getIdToken(false);
        const data = await searchJobsApi(idToken, {
          q,
          company,
          location: opts.overrideLocation !== undefined ? opts.overrideLocation : location,
          jobType,
          experienceLevel,
          skills,
          provider: opts.overrideProvider !== undefined ? opts.overrideProvider : provider,
          sort: opts.overrideSort !== undefined ? opts.overrideSort : sort,
          page: opts.targetPage,
          pageSize: 15,
          refresh: opts.forceRefresh,
        });
        setResult(data);
        setPage(data.metrics.page);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to fetch live job listings right now.'
        );
      } finally {
        setLoading(false);
      }
    },
    [user, q, company, location, jobType, experienceLevel, skills, provider, sort]
  );

  // Initial live fetch on page mount
  useEffect(() => {
    if (!user) return;
    void runSearch({ targetPage: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void runSearch({ targetPage: 1 });
  }

  function handleResetFilters() {
    setQ('');
    setCompany('');
    setLocation('');
    setJobType('');
    setExperienceLevel('');
    setSkills('');
    setProvider('all');
    setSort('relevance');
    setPage(1);
    if (!user) return;
    setLoading(true);
    setErrorMessage(null);
    void user
      .getIdToken(false)
      .then((token) =>
        searchJobsApi(token, {
          provider: 'all',
          sort: 'relevance',
          page: 1,
          pageSize: 15,
        })
      )
      .then((data) => {
        setResult(data);
        setPage(data.metrics.page);
      })
      .catch((err) => {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to load live jobs.');
      })
      .finally(() => setLoading(false));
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
        setSaveFeedback(`Saved "${job.title}" (${job.company}) to Cloud Firestore.`);
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not update Saved Jobs.');
    } finally {
      setSavingJobId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-blue-700">Phase 4 · Live Job Discovery</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Find Real Jobs &amp; Internships
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Live openings retrieved server-side from official employer ATS APIs (Greenhouse &amp;
            Lever) and public job board APIs (Remotive, Arbeitnow
            {providersSummary?.adzunaConfigured ? ', Adzuna India' : ''}). Zero scraped or mock
            listings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <LinkButton to="/companies" variant="secondary" size="md">
            <Building2 className="h-4 w-4" aria-hidden="true" />
            Browse Companies
          </LinkButton>
          <LinkButton to="/saved-jobs" variant="secondary" size="md">
            <Bookmark className="h-4 w-4" aria-hidden="true" />
            Saved Jobs ({savedJobs.length})
          </LinkButton>
        </div>
      </header>

      {/* Optional Adzuna India configuration notice when not set */}
      {providersSummary && !providersSummary.adzunaConfigured && (
        <NoticeBanner variant="info" title="Live public providers active · Adzuna India optional">
          <p className="text-xs text-slate-700">
            Greenhouse, Lever, Remotive, and Arbeitnow are live right now. To additionally include{' '}
            <strong>Adzuna India</strong> regional listings, add <span className="font-mono">ADZUNA_APP_ID</span>{' '}
            and <span className="font-mono">ADZUNA_APP_KEY</span> in server Secrets.
          </p>
        </NoticeBanner>
      )}

      {/* Search & Filter Panel */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="space-y-1">
              <label htmlFor="jobs-q" className="block text-xs font-semibold text-slate-800">
                Role or keyword
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="jobs-q"
                  type="text"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={profile?.targetRole || 'e.g., Backend Engineer, Frontend, Intern'}
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="jobs-company" className="block text-xs font-semibold text-slate-800">
                Company
              </label>
              <input
                id="jobs-company"
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g., Razorpay, Meesho, Stripe, MongoDB"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="jobs-location" className="block text-xs font-semibold text-slate-800">
                Location
              </label>
              <input
                id="jobs-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., India, Bengaluru, Remote, Pune"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1">
              <label htmlFor="jobs-type" className="block text-xs font-semibold text-slate-800">
                Job type
              </label>
              <select
                id="jobs-type"
                value={jobType}
                onChange={(e) => setJobType(e.target.value as JobTypeFilter)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="">All job types</option>
                <option value="internship">Internship</option>
                <option value="full_time">Full-time</option>
                <option value="contract">Contract</option>
                <option value="part_time">Part-time</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="jobs-exp" className="block text-xs font-semibold text-slate-800">
                Experience level
              </label>
              <select
                id="jobs-exp"
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevelFilter)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="">Any level</option>
                <option value="internship">Internship</option>
                <option value="entry_level">Entry level / Fresher</option>
                <option value="mid_level">Mid level</option>
                <option value="senior">Senior / Staff</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="jobs-skills" className="block text-xs font-semibold text-slate-800">
                Skills (comma-separated)
              </label>
              <input
                id="jobs-skills"
                type="text"
                value={skills}
                onChange={(e) => setSkills(e.target.value)}
                placeholder="e.g., Python, React, SQL"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="jobs-provider" className="block text-xs font-semibold text-slate-800">
                Data source
              </label>
              <select
                id="jobs-provider"
                value={provider}
                onChange={(e) => {
                  const next = e.target.value as ProviderScopeFilter;
                  setProvider(next);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="all">All connected sources</option>
                <option value="direct_ats">Direct Company ATS (Greenhouse &amp; Lever)</option>
                <option value="remotive">Remotive Public API</option>
                <option value="arbeitnow">Arbeitnow Public API</option>
                <option value="adzuna_in">
                  Adzuna India {providersSummary?.adzunaConfigured ? '' : '(not configured)'}
                </option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="jobs-sort" className="block text-xs font-semibold text-slate-800">
                Sort by
              </label>
              <select
                id="jobs-sort"
                value={sort}
                onChange={(e) => setSort(e.target.value as JobSortOption)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="relevance">Relevance</option>
                <option value="newest">Newest posted</option>
                <option value="company_asc">Company (A–Z)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs text-slate-500 mr-1">
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Quick location:
              </span>
              {QUICK_LOCATIONS.map((loc) => {
                const active = location.trim().toLowerCase() === loc.toLowerCase();
                return (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => {
                      const nextLoc = active ? '' : loc;
                      setLocation(nextLoc);
                      void runSearch({ targetPage: 1, overrideLocation: nextLoc });
                    }}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {loc}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetFilters}
                disabled={loading}
              >
                Reset
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void runSearch({ targetPage: page, forceRefresh: true })}
                disabled={loading}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                Refresh Live
              </Button>
              <Button type="submit" variant="primary" size="md" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Searching...
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" aria-hidden="true" />
                    Search Jobs
                  </>
                )}
              </Button>
            </div>
          </div>
        </form>
      </section>

      {errorMessage && (
        <NoticeBanner variant="error" title="Job search failed">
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

      {/* Honest Count Breakdown */}
      {result && (
        <JobMetricsBar
          metrics={result.metrics}
          providers={result.providers}
          retrievedAt={result.retrievedAt}
        />
      )}

      {/* Results List */}
      {loading && !result ? (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
          <span>Fetching live job openings from connected providers...</span>
        </div>
      ) : result && result.jobs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-3">
          <h2 className="text-base font-semibold text-slate-950">
            No live listings matched these exact filters
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Try broadening your location, clearing experience level, or switching data sources.
            EvidenceLens only displays real listings returned by connected providers.
          </p>
          <div className="pt-1">
            <Button type="button" variant="secondary" size="md" onClick={handleResetFilters}>
              Clear Filters
            </Button>
          </div>
        </div>
      ) : result ? (
        <div className="space-y-4">
          <div className="space-y-3">
            {result.jobs.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                isSaved={savedIdSet.has(job.id)}
                saving={savingJobId === job.id}
                onToggleSave={(target) => void handleToggleSave(target)}
              />
            ))}
          </div>

          {/* Pagination */}
          {result.metrics.totalPages > 1 && (
            <nav
              aria-label="Job search pagination"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3"
            >
              <p className="text-xs text-slate-600">
                Showing page <strong>{result.metrics.page}</strong> of{' '}
                <strong>{result.metrics.totalPages}</strong> ({result.metrics.filteredCount} matching
                unique listings)
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={loading || result.metrics.page <= 1}
                  onClick={() => void runSearch({ targetPage: result.metrics.page - 1 })}
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={loading || result.metrics.page >= result.metrics.totalPages}
                  onClick={() => void runSearch({ targetPage: result.metrics.page + 1 })}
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

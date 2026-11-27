import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Briefcase,
  Building2,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button, LinkButton } from '../../components/ui/Button';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { isSafeHttpUrl } from '../../lib/evidenceTypes';
import { searchCompaniesApi } from '../../lib/jobsApi';
import { formatTimestampReadable, type CompaniesSearchResponse } from '../../lib/jobTypes';

export function CompaniesPage() {
  const { user } = useAuth();

  const [query, setQuery] = useState('');
  const [indiaOrRemoteOnly, setIndiaOrRemoteOnly] = useState(false);
  const [data, setData] = useState<CompaniesSearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadCompanies = useCallback(
    async (opts: { q?: string; indiaOrRemote?: boolean; refresh?: boolean }) => {
      if (!user) return;
      setLoading(true);
      setErrorMessage(null);
      try {
        const idToken = await user.getIdToken(false);
        const res = await searchCompaniesApi(idToken, {
          q: opts.q !== undefined ? opts.q : query,
          indiaOrRemote:
            opts.indiaOrRemote !== undefined ? opts.indiaOrRemote : indiaOrRemoteOnly,
          refresh: opts.refresh,
        });
        setData(res);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to fetch live company openings right now.'
        );
      } finally {
        setLoading(false);
      }
    },
    [user, query, indiaOrRemoteOnly]
  );

  useEffect(() => {
    if (!user) return;
    void loadCompanies({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void loadCompanies({});
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-blue-700">Phase 4 · Company Discovery</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Companies with Live Openings
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Search verified direct company ATS boards (Greenhouse &amp; Lever) and connected public
            job boards. Every opening count is retrieved live—never hardcoded or invented.
          </p>
        </div>

        <LinkButton to="/jobs" variant="secondary" size="md">
          <Briefcase className="h-4 w-4" aria-hidden="true" />
          All Live Jobs
        </LinkButton>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1">
              <label htmlFor="company-search-input" className="block text-xs font-semibold text-slate-800">
                Search company name
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="company-search-input"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g., Razorpay, Meesho, CRED, Stripe, MongoDB, Datadog..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => void loadCompanies({ refresh: true })}
                disabled={loading}
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                Refresh
              </Button>
              <Button type="submit" variant="primary" size="md" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Searching...
                  </>
                ) : (
                  'Search Companies'
                )}
              </Button>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={indiaOrRemoteOnly}
              onChange={(e) => {
                const checked = e.target.checked;
                setIndiaOrRemoteOnly(checked);
                void loadCompanies({ indiaOrRemote: checked });
              }}
              className="h-4 w-4 rounded border-slate-300 text-blue-700"
            />
            <span>Show only companies with India or Remote openings right now</span>
          </label>
        </form>
      </section>

      {errorMessage && (
        <NoticeBanner variant="error" title="Could not load companies">
          {errorMessage}
        </NoticeBanner>
      )}

      {data && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            Showing <strong>{data.companies.length}</strong> of{' '}
            <strong>{data.totalMatched}</strong> matched companies with live API responses
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            Retrieved {formatTimestampReadable(data.retrievedAt)}
          </span>
        </div>
      )}

      {loading && !data ? (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
          <span>Querying live company job boards...</span>
        </div>
      ) : data && data.companies.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-3">
          <h2 className="text-base font-semibold text-slate-950">No matching companies found</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            No live openings were returned for &ldquo;{query}&rdquo; across connected APIs. Try
            another company name or uncheck the India/Remote filter.
          </p>
        </div>
      ) : data ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {data.companies.map((comp) => {
            const safeBoardUrl =
              comp.boardUrl && isSafeHttpUrl(comp.boardUrl) ? comp.boardUrl : '';

            return (
              <article
                key={`${comp.sourceType}-${comp.slug}`}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 shrink-0">
                        <Building2 className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-base font-semibold text-slate-950 truncate">
                          {comp.name}
                        </h2>
                        <p className="text-[11px] text-slate-500 truncate">{comp.sourceName}</p>
                      </div>
                    </div>

                    {comp.sourceType !== 'board_aggregated' && (
                      <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800 shrink-0">
                        Direct ATS
                      </span>
                    )}
                  </div>

                  {comp.status === 'error' ? (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                      Board temporarily unavailable ({comp.errorMessage || 'API error'}).
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <p className="text-[11px] text-slate-500">Live openings</p>
                        <p className="text-lg font-bold font-mono text-slate-950">
                          {comp.openingsCount !== null ? comp.openingsCount.toLocaleString() : '—'}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <p className="text-[11px] text-slate-500">India / Remote</p>
                        <p className="text-lg font-bold font-mono text-blue-800">
                          {comp.indiaOrRemoteCount !== null
                            ? comp.indiaOrRemoteCount.toLocaleString()
                            : '—'}
                        </p>
                      </div>
                    </div>
                  )}

                  {comp.sampleLocations.length > 0 && (
                    <div className="flex items-start gap-1.5 text-xs text-slate-600">
                      <MapPin className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                      <span className="line-clamp-2">{comp.sampleLocations.join(' · ')}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <Link
                    to={`/companies/${encodeURIComponent(comp.slug)}/jobs`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900"
                  >
                    <span>View Live Openings</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>

                  {safeBoardUrl && (
                    <a
                      href={safeBoardUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
                    >
                      <span>Source</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

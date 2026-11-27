import { useState } from 'react';
import { ChevronDown, ChevronUp, Clock, Info } from 'lucide-react';
import {
  formatTimestampReadable,
  type JobSearchMetrics,
  type ProviderQueryStatus,
} from '../../lib/jobTypes';

interface JobMetricsBarProps {
  metrics: JobSearchMetrics;
  providers: ProviderQueryStatus[];
  retrievedAt: string;
}

export function JobMetricsBar({ metrics, providers, retrievedAt }: JobMetricsBarProps) {
  const [showProviders, setShowProviders] = useState(false);

  const errorProviders = providers.filter((p) => p.status === 'error');
  const unconfiguredProviders = providers.filter((p) => p.status === 'not_configured');

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <Clock className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
          <span>
            Live data retrieved: <strong className="text-slate-900">{formatTimestampReadable(retrievedAt)}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowProviders((prev) => !prev)}
          aria-expanded={showProviders}
          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
        >
          <span>
            Provider breakdown ({providers.length})
          </span>
          {showProviders ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Explicit 5-part count transparency bar */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-0.5">
          <p className="text-[11px] font-medium text-slate-500">Provider-reported total</p>
          <p className="text-lg font-bold text-slate-950 font-mono">
            {metrics.providerReportedTotal !== null
              ? metrics.providerReportedTotal.toLocaleString()
              : 'Not supplied'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-0.5">
          <p className="text-[11px] font-medium text-slate-500">Fetched from APIs</p>
          <p className="text-lg font-bold text-slate-950 font-mono">
            {metrics.fetchedCount.toLocaleString()}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-0.5">
          <p className="text-[11px] font-medium text-slate-500">Unique (deduplicated)</p>
          <p className="text-lg font-bold text-slate-950 font-mono">
            {metrics.uniqueCount.toLocaleString()}
          </p>
          {metrics.duplicatesRemoved > 0 && (
            <p className="text-[10px] text-slate-500">
              {metrics.duplicatesRemoved} duplicate{metrics.duplicatesRemoved === 1 ? '' : 's'} removed
            </p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-0.5">
          <p className="text-[11px] font-medium text-slate-500">Matching filters</p>
          <p className="text-lg font-bold text-blue-800 font-mono">
            {metrics.filteredCount.toLocaleString()}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-0.5">
          <p className="text-[11px] font-medium text-slate-500">Shown on page</p>
          <p className="text-lg font-bold text-slate-950 font-mono">
            {metrics.returnedCount}
          </p>
          <p className="text-[10px] text-slate-500">
            Page {metrics.page} of {metrics.totalPages}
          </p>
        </div>
      </div>

      <p className="flex items-start gap-1.5 text-xs text-slate-600">
        <Info className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
        <span>{metrics.providerReportedTotalNote}</span>
      </p>

      {errorProviders.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <strong>Partial source outage:</strong>{' '}
          {errorProviders.map((p) => `${p.label} (${p.errorMessage || 'unavailable'})`).join('; ')}.
          Showing available live sources only.
        </div>
      )}

      {unconfiguredProviders.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
          {unconfiguredProviders.map((p) => p.errorMessage).join(' ')}
        </div>
      )}

      {showProviders && (
        <div className="overflow-x-auto border-t border-slate-200 pt-3">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-1.5 pr-3 font-medium">Source</th>
                <th className="py-1.5 pr-3 font-medium">Status</th>
                <th className="py-1.5 pr-3 font-medium">Provider Total</th>
                <th className="py-1.5 pr-3 font-medium">Returned</th>
                <th className="py-1.5 font-medium">Retrieved</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {providers.map((p, idx) => (
                <tr key={`${p.provider}-${p.label}-${idx}`}>
                  <td className="py-1.5 pr-3 font-medium text-slate-900">{p.label}</td>
                  <td className="py-1.5 pr-3">
                    {p.status === 'ok' ? (
                      <span className="text-emerald-700 font-medium">
                        Live{p.cached ? ' (cached ≤5m)' : ''}
                      </span>
                    ) : p.status === 'not_configured' ? (
                      <span className="text-slate-500">Not configured</span>
                    ) : (
                      <span className="text-red-700">Error: {p.errorMessage}</span>
                    )}
                  </td>
                  <td className="py-1.5 pr-3 font-mono">
                    {p.providerReportedTotal !== null
                      ? p.providerReportedTotal.toLocaleString()
                      : 'Not supplied'}
                  </td>
                  <td className="py-1.5 pr-3 font-mono">{p.fetchedCount}</td>
                  <td className="py-1.5 text-slate-500">
                    {formatTimestampReadable(p.retrievedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

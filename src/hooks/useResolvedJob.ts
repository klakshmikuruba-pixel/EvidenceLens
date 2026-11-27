import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { fetchLiveJobByIdApi } from '../lib/phase5Api';
import { getSavedJobById } from '../lib/roadmapStore';
import {
  slugifyCompanyName,
  type JobProviderId,
  type NormalizedJob,
  type StoredSavedJob,
} from '../lib/jobTypes';

function savedJobToNormalized(saved: StoredSavedJob): NormalizedJob {
  const validProviders = new Set<JobProviderId>([
    'greenhouse',
    'lever',
    'remotive',
    'arbeitnow',
    'adzuna_in',
  ]);
  const provider: JobProviderId = validProviders.has(saved.provider as JobProviderId)
    ? (saved.provider as JobProviderId)
    : 'greenhouse';

  return {
    id: saved.id,
    provider,
    sourceName: saved.sourceName || saved.provider,
    externalJobId: saved.externalJobId,
    title: saved.title,
    company: saved.company,
    companySlug: slugifyCompanyName(saved.company),
    location: saved.location || 'Location not specified',
    remote: /\bremote\b/i.test(saved.location || ''),
    jobType: saved.jobType || '',
    experienceLevel: saved.experienceLevel || '',
    requiredSkills: Array.isArray(saved.requiredSkills) ? saved.requiredSkills : [],
    descriptionSnippet: saved.descriptionSnippet || '',
    descriptionText: saved.descriptionSnippet || '',
    salaryText: '',
    applicationUrl: saved.applicationUrl || '',
    canonicalUrl: saved.applicationUrl || '',
    postedAt: null,
    retrievedAt: saved.retrievedAt || '',
  };
}

export function useResolvedJob(jobId: string): {
  job: NormalizedJob | null;
  sourceOrigin: 'navigation_state' | 'live_api' | 'saved_snapshot' | null;
  loading: boolean;
  error: string | null;
} {
  const { user } = useAuth();
  const location = useLocation();
  const stateJob = (location.state as { job?: NormalizedJob } | null)?.job ?? null;
  const matchingStateJob = stateJob && stateJob.id === jobId ? stateJob : null;

  const [job, setJob] = useState<NormalizedJob | null>(matchingStateJob);
  const [sourceOrigin, setSourceOrigin] = useState<
    'navigation_state' | 'live_api' | 'saved_snapshot' | null
  >(matchingStateJob ? 'navigation_state' : null);
  const [loading, setLoading] = useState(!matchingStateJob);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (matchingStateJob) {
      setJob(matchingStateJob);
      setSourceOrigin('navigation_state');
      setLoading(false);
      setError(null);
      return;
    }

    if (!user || !jobId) return;
    let cancelled = false;

    async function resolve() {
      setLoading(true);
      setError(null);
      let savedFallback: NormalizedJob | null = null;

      try {
        const saved = await getSavedJobById(user!.uid, jobId);
        if (saved && !cancelled) {
          savedFallback = savedJobToNormalized(saved);
          setJob(savedFallback);
          setSourceOrigin('saved_snapshot');
        }
      } catch {
        // Continue to live API lookup
      }

      try {
        const idToken = await user!.getIdToken(false);
        const res = await fetchLiveJobByIdApi(idToken, jobId);
        if (!cancelled && res.job) {
          setJob(res.job);
          setSourceOrigin('live_api');
          setLoading(false);
          return;
        }
      } catch (err) {
        if (!cancelled && !savedFallback) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not find this live job listing. It may have closed or moved.'
          );
        }
      }

      if (!cancelled) {
        setLoading(false);
      }
    }

    void resolve();

    return () => {
      cancelled = true;
    };
  }, [user, jobId, matchingStateJob]);

  return { job, sourceOrigin, loading, error };
}

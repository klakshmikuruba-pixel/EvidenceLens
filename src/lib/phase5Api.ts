import type { NormalizedJob } from './jobTypes';
import type { EvidenceLike, JobMatchSubject } from './phase5Engine';
import type {
  GapCoachResponse,
  GenerateRoadmapApiResponse,
  LearningResourcesResponse,
} from './phase5Types';

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const errMsg =
      parsed && typeof parsed === 'object' && 'error' in parsed && typeof parsed.error === 'string'
        ? parsed.error
        : `Request failed with HTTP ${response.status}.`;
    throw new Error(errMsg);
  }

  return parsed as T;
}

export async function fetchLiveJobByIdApi(
  idToken: string,
  jobId: string
): Promise<{ job: NormalizedJob }> {
  const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  return parseJsonOrThrow<{ job: NormalizedJob }>(response);
}

export async function analyzeJobGapsApi(
  idToken: string,
  params: {
    job: JobMatchSubject;
    evidenceItems: EvidenceLike[];
    useAi: boolean;
  }
): Promise<GapCoachResponse> {
  const response = await fetch('/api/phase5/analyze-gap', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow<GapCoachResponse>(response);
}

export async function generateRoadmapApi(
  idToken: string,
  params: {
    job: JobMatchSubject;
    evidenceItems: EvidenceLike[];
    useAi: boolean;
  }
): Promise<GenerateRoadmapApiResponse> {
  const response = await fetch('/api/phase5/generate-roadmap', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow<GenerateRoadmapApiResponse>(response);
}

export async function fetchLearningResourcesApi(
  idToken: string,
  skills: string[],
  refresh = false
): Promise<LearningResourcesResponse> {
  const query = new URLSearchParams();
  query.set('skills', skills.join(','));
  if (refresh) query.set('refresh', 'true');
  const response = await fetch(`/api/learning/resources?${query.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  return parseJsonOrThrow<LearningResourcesResponse>(response);
}

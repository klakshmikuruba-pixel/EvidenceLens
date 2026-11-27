import type {
  CompaniesSearchResponse,
  CompanyJobsResponse,
  ExperienceLevelFilter,
  JobProvidersSummary,
  JobSearchResponse,
  JobSortOption,
  JobTypeFilter,
  ProviderScopeFilter,
} from './jobTypes';

export interface SearchJobsQuery {
  q?: string;
  company?: string;
  location?: string;
  jobType?: JobTypeFilter;
  experienceLevel?: ExperienceLevelFilter;
  skills?: string;
  provider?: ProviderScopeFilter;
  sort?: JobSortOption;
  page?: number;
  pageSize?: number;
  refresh?: boolean;
}

async function fetchAuthedJson<T>(url: string, idToken: string): Promise<T> {
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
  });

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
        ? body.error
        : `Request failed with status ${response.status}.`;
    throw new Error(message);
  }

  return body as T;
}

export async function fetchJobProvidersSummary(idToken: string): Promise<JobProvidersSummary> {
  return fetchAuthedJson<JobProvidersSummary>('/api/jobs/providers', idToken);
}

export async function searchJobsApi(
  idToken: string,
  query: SearchJobsQuery
): Promise<JobSearchResponse> {
  const params = new URLSearchParams();
  if (query.q?.trim()) params.set('q', query.q.trim());
  if (query.company?.trim()) params.set('company', query.company.trim());
  if (query.location?.trim()) params.set('location', query.location.trim());
  if (query.jobType) params.set('jobType', query.jobType);
  if (query.experienceLevel) params.set('experienceLevel', query.experienceLevel);
  if (query.skills?.trim()) params.set('skills', query.skills.trim());
  if (query.provider) params.set('provider', query.provider);
  if (query.sort) params.set('sort', query.sort);
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));
  if (query.refresh) params.set('refresh', 'true');

  return fetchAuthedJson<JobSearchResponse>(`/api/jobs/search?${params.toString()}`, idToken);
}

export async function searchCompaniesApi(
  idToken: string,
  params: { q?: string; indiaOrRemote?: boolean; refresh?: boolean }
): Promise<CompaniesSearchResponse> {
  const search = new URLSearchParams();
  if (params.q?.trim()) search.set('q', params.q.trim());
  if (params.indiaOrRemote) search.set('indiaOrRemote', 'true');
  if (params.refresh) search.set('refresh', 'true');

  return fetchAuthedJson<CompaniesSearchResponse>(`/api/companies?${search.toString()}`, idToken);
}

export async function fetchCompanyJobsApi(
  idToken: string,
  companySlug: string,
  query: Omit<SearchJobsQuery, 'company' | 'provider'>
): Promise<CompanyJobsResponse> {
  const params = new URLSearchParams();
  if (query.q?.trim()) params.set('q', query.q.trim());
  if (query.location?.trim()) params.set('location', query.location.trim());
  if (query.jobType) params.set('jobType', query.jobType);
  if (query.experienceLevel) params.set('experienceLevel', query.experienceLevel);
  if (query.skills?.trim()) params.set('skills', query.skills.trim());
  if (query.sort) params.set('sort', query.sort);
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));
  if (query.refresh) params.set('refresh', 'true');

  return fetchAuthedJson<CompanyJobsResponse>(
    `/api/companies/${encodeURIComponent(companySlug)}/jobs?${params.toString()}`,
    idToken
  );
}

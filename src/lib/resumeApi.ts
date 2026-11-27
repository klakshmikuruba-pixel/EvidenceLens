import {
  MAX_RESUME_BYTES,
  type ParsedResumePayload,
} from './evidenceTypes';

export interface ClientFileCheck {
  valid: boolean;
  error?: string;
}

export function validateClientResumeFile(file: File | null): ClientFileCheck {
  if (!file) {
    return { valid: false, error: 'Select a PDF or DOCX resume file first.' };
  }
  if (file.size === 0) {
    return { valid: false, error: 'The selected file is empty (0 bytes).' };
  }
  if (file.size > MAX_RESUME_BYTES) {
    return {
      valid: false,
      error: `File size (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds the 5 MB limit.`,
    };
  }
  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
    return {
      valid: false,
      error: 'Only PDF (.pdf) and Microsoft Word (.docx) resumes are supported.',
    };
  }
  return { valid: true };
}

export interface ApiHealthInfo {
  ok: boolean;
  ocrSupported: boolean;
  maxResumeBytes: number;
  aiConfigured: boolean;
}

export async function fetchResumeApiHealth(): Promise<ApiHealthInfo | null> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return null;
    return (await res.json()) as ApiHealthInfo;
  } catch {
    return null;
  }
}

export async function uploadAndParseResume(params: {
  file: File;
  idToken: string;
  useAiExtraction: boolean;
}): Promise<ParsedResumePayload> {
  const formData = new FormData();
  formData.append('resume', params.file);
  formData.append('useAiExtraction', params.useAiExtraction ? 'true' : 'false');

  const response = await fetch('/api/resume/parse', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.idToken}`,
    },
    body: formData,
  });

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    throw new Error(`Resume parser returned an unreadable response (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    const errObj = data as { error?: string };
    throw new Error(errObj?.error || `Resume parsing failed (HTTP ${response.status}).`);
  }

  return data as ParsedResumePayload;
}

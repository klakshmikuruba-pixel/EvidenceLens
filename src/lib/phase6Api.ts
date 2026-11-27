import type {
  ApplicationFormInput,
  PrivacyRuntimeSummary,
  SanitizedApplicationData,
} from './phase6Types';

export interface ServerApplicationValidationResponse {
  valid: true;
  data: SanitizedApplicationData;
}

export async function validateApplicationOnServer(
  idToken: string,
  input: Partial<ApplicationFormInput>
): Promise<SanitizedApplicationData> {
  const response = await fetch('/api/applications/validate', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(input),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    valid?: boolean;
    data?: SanitizedApplicationData;
    error?: string;
  };

  if (!response.ok || !payload.valid || !payload.data) {
    throw new Error(payload.error || `Application validation failed (HTTP ${response.status}).`);
  }

  return payload.data;
}

export async function fetchPrivacyRuntimeSummary(idToken: string): Promise<PrivacyRuntimeSummary> {
  const response = await fetch('/api/privacy/summary', {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });

  const payload = (await response.json().catch(() => ({}))) as PrivacyRuntimeSummary & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(payload.error || `Unable to load privacy summary (HTTP ${response.status}).`);
  }

  return payload;
}

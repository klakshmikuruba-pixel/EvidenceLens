import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CachedCerts {
  certs: Record<string, string>;
  expiresAt: number;
}

let cachedCerts: CachedCerts | null = null;
let cachedProjectId: string | null = null;

const CERTS_FETCH_TIMEOUT_MS = 8000;

function getConfiguredProjectId(): string {
  if (cachedProjectId) return cachedProjectId;
  const envProjectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  if (envProjectId) {
    cachedProjectId = envProjectId;
    return cachedProjectId;
  }
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as { projectId?: string };
  if (!parsed.projectId) {
    throw new Error('Firebase projectId is missing from firebase-applet-config.json');
  }
  cachedProjectId = parsed.projectId;
  return cachedProjectId;
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }

  const res = await fetch(CERTS_URL, {
    signal: AbortSignal.timeout(CERTS_FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public keys (HTTP ${res.status}).`);
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSeconds = maxAgeMatch ? Math.min(Number(maxAgeMatch[1]), 21600) : 3600;
  const certs = (await res.json()) as Record<string, string>;

  cachedCerts = {
    certs,
    expiresAt: now + maxAgeSeconds * 1000,
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const raw = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(raw) as T;
}

export interface VerifiedFirebaseToken {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export class TokenVerificationError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Cryptographically verifies a Firebase Auth ID token (RS256) against Google's
 * SecureToken X.509 public certificates without requiring Firebase Admin IAM.
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseToken> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new TokenVerificationError(401, 'INVALID_TOKEN', 'Malformed authentication token.');
  }

  const [headerSeg, payloadSeg, sigSeg] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
  };

  try {
    header = decodeBase64UrlJson(headerSeg);
    payload = decodeBase64UrlJson(payloadSeg);
  } catch {
    throw new TokenVerificationError(401, 'INVALID_TOKEN', 'Unable to decode authentication token.');
  }

  if (header.alg !== 'RS256' || !header.kid) {
    throw new TokenVerificationError(401, 'INVALID_TOKEN', 'Unsupported authentication token algorithm.');
  }

  const projectId = getConfiguredProjectId();
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const nowSeconds = Math.floor(Date.now() / 1000);

  if (payload.aud !== projectId || payload.iss !== expectedIssuer) {
    throw new TokenVerificationError(401, 'INVALID_TOKEN', 'Token audience or issuer mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new TokenVerificationError(401, 'INVALID_TOKEN', 'Token subject is missing.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds) {
    throw new TokenVerificationError(401, 'TOKEN_EXPIRED', 'Your session token has expired. Please refresh and try again.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSeconds + 300) {
    throw new TokenVerificationError(401, 'INVALID_TOKEN', 'Token issued-at timestamp is invalid.');
  }

  let certs = await fetchGooglePublicCerts();
  let certPem = certs[header.kid];
  if (!certPem) {
    // Force refresh once in case Google rotated keys.
    cachedCerts = null;
    certs = await fetchGooglePublicCerts();
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new TokenVerificationError(401, 'INVALID_TOKEN', 'Unknown Firebase signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerSeg}.${payloadSeg}`);
  verifier.end();

  const sigNormalized = sigSeg.replace(/-/g, '+').replace(/_/g, '/');
  const sigPadded = sigNormalized.padEnd(Math.ceil(sigNormalized.length / 4) * 4, '=');
  const sigBuffer = Buffer.from(sigPadded, 'base64');

  const isSignatureValid = verifier.verify(certPem, sigBuffer);
  if (!isSignatureValid) {
    throw new TokenVerificationError(401, 'INVALID_TOKEN', 'Authentication token signature is invalid.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
    emailVerified: payload.email_verified === true,
  };
}

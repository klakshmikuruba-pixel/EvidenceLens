import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

process.env.EVIDENCELENS_TEST_NO_LISTEN = 'true';

const { createExpressApp } = await import('../server.ts');

async function withTestServer(
  envOverrides: Record<string, string | undefined>,
  fn: (baseUrl: string) => Promise<void>
) {
  const previous: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(envOverrides)) {
    previous[k] = process.env[k];
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }

  const app = createExpressApp();
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const { port } = server.address() as AddressInfo;
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    for (const [k, v] of Object.entries(previous)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }
  }
}

test('Phase 7 Server Hardening: sets baseline security headers and omits x-powered-by', async () => {
  await withTestServer({ ALLOWED_ORIGINS: '' }, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(
      res.headers.get('permissions-policy'),
      'camera=(), microphone=(), geolocation=()'
    );
    const body = (await res.json()) as { ok?: boolean; service?: string };
    assert.equal(body.ok, true);
    assert.equal(body.service, 'evidencelens-api');
  });
});

test('Phase 7 Server Hardening: unknown /api routes return structured JSON 404 instead of HTML', async () => {
  await withTestServer({ ALLOWED_ORIGINS: '' }, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/non-existent-endpoint`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type') || '', /application\/json/i);
    const body = (await res.json()) as { code?: string; error?: string };
    assert.equal(body.code, 'API_NOT_FOUND');
    assert.ok(body.error);
  });
});

test('Phase 7 Server Hardening: malformed JSON returns clean 400 JSON without stack trace', async () => {
  await withTestServer({ ALLOWED_ORIGINS: '' }, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/applications/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken":',
    });
    assert.equal(res.status, 400);
    assert.match(res.headers.get('content-type') || '', /application\/json/i);
    const text = await res.text();
    assert.doesNotMatch(text, /SyntaxError|at JSON\.parse|node_modules/i);
    const parsed = JSON.parse(text) as { code?: string };
    assert.equal(parsed.code, 'INVALID_JSON');
  });
});

test('Phase 7 Server Hardening: all protected workspace APIs reject unauthenticated requests with 401', async () => {
  await withTestServer({ ALLOWED_ORIGINS: '' }, async (baseUrl) => {
    const endpoints: Array<{ method: string; path: string }> = [
      { method: 'POST', path: '/api/resume/parse' },
      { method: 'GET', path: '/api/jobs/providers' },
      { method: 'GET', path: '/api/jobs/search?q=software' },
      { method: 'GET', path: '/api/companies' },
      { method: 'GET', path: '/api/jobs/greenhouse_test_1' },
      { method: 'POST', path: '/api/phase5/analyze-gap' },
      { method: 'POST', path: '/api/phase5/generate-roadmap' },
      { method: 'GET', path: '/api/learning/resources?skills=Python' },
      { method: 'POST', path: '/api/applications/validate' },
      { method: 'GET', path: '/api/privacy/summary' },
    ];

    for (const ep of endpoints) {
      const res = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: ep.method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
        body: ep.method === 'POST' ? '{}' : undefined,
      });
      assert.equal(res.status, 401, `${ep.method} ${ep.path} must return 401 without token`);
      const body = (await res.json()) as { code?: string };
      assert.equal(body.code, 'AUTH_REQUIRED');
    }
  });
});

test('Phase 7 Server Hardening: optional ALLOWED_ORIGINS enforces exact origin allowlist without wildcards', async () => {
  await withTestServer(
    { ALLOWED_ORIGINS: 'https://evidencelens.example.com, *' },
    async (baseUrl) => {
      const allowedRes = await fetch(`${baseUrl}/api/health`, {
        headers: { Origin: 'https://evidencelens.example.com' },
      });
      assert.equal(
        allowedRes.headers.get('access-control-allow-origin'),
        'https://evidencelens.example.com'
      );

      const blockedRes = await fetch(`${baseUrl}/api/health`, {
        headers: { Origin: 'https://evil.example.net' },
      });
      assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);
    }
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTHENTICATED_NAV_LINKS,
  PUBLIC_NAV_LINKS,
  isProtectedPath,
  resolveBreadcrumb,
} from './routes';

test('public top bar maintains 4 concise links', () => {
  assert.equal(PUBLIC_NAV_LINKS.length, 4);
  assert.deepEqual(
    PUBLIC_NAV_LINKS.map((l) => l.to),
    ['/how-it-works', '/students', '/colleges', '/privacy']
  );
});

test('authenticated navigation includes all 9 required workspace destinations', () => {
  assert.equal(AUTHENTICATED_NAV_LINKS.length, 9);
  assert.deepEqual(
    AUTHENTICATED_NAV_LINKS.map((l) => l.label),
    [
      'Dashboard',
      'Find Jobs',
      'Companies',
      'Evidence Profile',
      'Career Roadmap',
      'Learning Resources',
      'Saved Jobs',
      'Applications',
      'Profile',
    ]
  );
});

test('isProtectedPath accurately distinguishes public, auth, and protected routes', () => {
  assert.equal(isProtectedPath('/'), false);
  assert.equal(isProtectedPath('/how-it-works'), false);
  assert.equal(isProtectedPath('/login'), false);
  assert.equal(isProtectedPath('/signup'), false);
  assert.equal(isProtectedPath('/verify-email'), false);

  assert.equal(isProtectedPath('/dashboard'), true);
  assert.equal(isProtectedPath('/jobs'), true);
  assert.equal(isProtectedPath('/jobs/abc-123/gaps'), true);
  assert.equal(isProtectedPath('/companies/acme/jobs'), true);
  assert.equal(isProtectedPath('/settings/privacy'), true);
});

test('resolveBreadcrumb resolves static and dynamic routes', () => {
  assert.deepEqual(resolveBreadcrumb('/dashboard'), {
    section: 'Workspace',
    title: 'Career Dashboard',
  });
  assert.deepEqual(resolveBreadcrumb('/jobs/xyz/gaps'), {
    section: 'Opportunities',
    title: 'Job Skill Gap',
  });
  assert.deepEqual(resolveBreadcrumb('/companies/foo/jobs'), {
    section: 'Opportunities',
    title: 'Company Jobs',
  });
  assert.deepEqual(resolveBreadcrumb('/applications/app-42'), {
    section: 'Tracking',
    title: 'Application Details',
  });
});

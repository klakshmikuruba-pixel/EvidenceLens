import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateProtectedAccess,
  isContinueUriError,
  mapFirebaseAuthError,
  sanitizeProfileUpdate,
  sanitizeStringList,
} from './authPolicy';

test('evaluateProtectedAccess enforces loading, authentication, and email verification', () => {
  assert.equal(evaluateProtectedAccess(false, null), 'loading');
  assert.equal(evaluateProtectedAccess(true, null), 'redirect_login');
  assert.equal(
    evaluateProtectedAccess(true, {
      uid: 'u_1',
      email: 'student@college.edu.in',
      emailVerified: false,
    }),
    'redirect_verify'
  );
  assert.equal(
    evaluateProtectedAccess(true, {
      uid: 'u_1',
      email: 'student@college.edu.in',
      emailVerified: true,
    }),
    'allow'
  );
});

test('mapFirebaseAuthError surfaces clear messages for Firebase Auth error codes', () => {
  assert.match(mapFirebaseAuthError({ code: 'auth/invalid-credential' }), /Invalid email or password/i);
  assert.match(mapFirebaseAuthError({ code: 'auth/user-disabled' }), /disabled/i);
  assert.match(mapFirebaseAuthError({ code: 'auth/expired-action-code' }), /expired/i);
  assert.match(
    mapFirebaseAuthError({ code: 'auth/operation-not-allowed' }, 'promising-coyote-p4cnq'),
    /Email\/Password authentication is not yet enabled.*promising-coyote-p4cnq/i
  );
  assert.match(
    mapFirebaseAuthError({ code: 'auth/unauthorized-domain' }, 'promising-coyote-p4cnq'),
    /Authorized domains/i
  );
  assert.equal(isContinueUriError({ code: 'auth/unauthorized-continue-uri' }), true);
  assert.equal(isContinueUriError({ code: 'auth/invalid-continue-uri' }), true);
  assert.equal(isContinueUriError({ code: 'auth/too-many-requests' }), false);
});

test('sanitizeStringList deduplicates, trims, and enforces max count and length', () => {
  const result = sanitizeStringList(
    [' Bengaluru ', 'bengaluru', 'Hyderabad', '', 'Pune', 'Mumbai'],
    3,
    12
  );
  assert.deepEqual(result, ['Bengaluru', 'Hyderabad', 'Pune']);
});

test('sanitizeProfileUpdate validates bounds synchronized with firebase-blueprint.json', () => {
  const emptyName = sanitizeProfileUpdate({ displayName: '   ' });
  assert.equal(emptyName.valid, false);

  const oversizedName = sanitizeProfileUpdate({ displayName: 'A'.repeat(85) });
  assert.equal(oversizedName.valid, false);

  const oversizedRole = sanitizeProfileUpdate({ targetRole: 'B'.repeat(105) });
  assert.equal(oversizedRole.valid, false);

  const valid = sanitizeProfileUpdate({
    displayName: '  Ananya Sharma  ',
    targetRole: '  Backend Developer Intern ',
    experienceLevel: 'student',
    remotePreference: 'hybrid',
    preferredLocations: ['Bengaluru', 'Pune', 'pune'],
    preferredJobTypes: ['internship', 'fresher'],
    onboardingCompleted: true,
  });

  assert.equal(valid.valid, true);
  if (valid.valid) {
    assert.equal(valid.data.displayName, 'Ananya Sharma');
    assert.equal(valid.data.targetRole, 'Backend Developer Intern');
    assert.deepEqual(valid.data.preferredLocations, ['Bengaluru', 'Pune']);
    assert.deepEqual(valid.data.preferredJobTypes, ['internship', 'fresher']);
    assert.equal(valid.data.onboardingCompleted, true);
  }
});

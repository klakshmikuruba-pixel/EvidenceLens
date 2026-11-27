import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePassword,
  normalizeEmail,
  sanitizeNextPath,
  validateEmail,
  validateLoginInput,
  validateResetPasswordInput,
  validateSignUpInput,
} from './validation';

test('normalizeEmail trims whitespace and lowercases', () => {
  assert.equal(normalizeEmail('  Student.Name@IITB.ac.in  '), 'student.name@iitb.ac.in');
});

test('validateEmail rejects empty and malformed addresses', () => {
  assert.ok(validateEmail(''));
  assert.ok(validateEmail('not-an-email'));
  assert.ok(validateEmail('student@domain'));
  assert.equal(validateEmail('ananya.sharma@college.edu.in'), null);
});

test('evaluatePassword checks all strength requirements', () => {
  assert.equal(evaluatePassword('short1A').allPassed, false);
  assert.equal(evaluatePassword('alllowercase1').allPassed, false);
  assert.equal(evaluatePassword('ALLUPPERCASE1').allPassed, false);
  assert.equal(evaluatePassword('NoNumbersHere').allPassed, false);
  assert.equal(evaluatePassword('StrongPass1').allPassed, true);
});

test('validateSignUpInput catches missing fields, weak passwords, mismatch, and terms', () => {
  const emptyResult = validateSignUpInput({
    displayName: '',
    email: '',
    password: '',
    confirmPassword: '',
    acceptedTerms: false,
  });
  assert.equal(emptyResult.valid, false);
  assert.ok(emptyResult.errors.displayName);
  assert.ok(emptyResult.errors.email);
  assert.ok(emptyResult.errors.password);
  assert.ok(emptyResult.errors.confirmPassword);
  assert.ok(emptyResult.errors.acceptedTerms);

  const mismatchResult = validateSignUpInput({
    displayName: 'Rohan Verma',
    email: 'rohan@example.edu',
    password: 'Password123',
    confirmPassword: 'Password456',
    acceptedTerms: true,
  });
  assert.equal(mismatchResult.valid, false);
  assert.ok(mismatchResult.errors.confirmPassword);

  const validResult = validateSignUpInput({
    displayName: 'Rohan Verma',
    email: 'rohan@example.edu',
    password: 'Password123',
    confirmPassword: 'Password123',
    acceptedTerms: true,
  });
  assert.equal(validResult.valid, true);
  assert.deepEqual(validResult.errors, {});
});

test('validateLoginInput and validateResetPasswordInput enforce constraints', () => {
  assert.equal(validateLoginInput({ email: 'bad', password: '' }).valid, false);
  assert.equal(validateLoginInput({ email: 'dev@college.edu', password: 'secret' }).valid, true);

  assert.equal(
    validateResetPasswordInput({ password: 'weak', confirmPassword: 'weak' }).valid,
    false
  );
  assert.equal(
    validateResetPasswordInput({ password: 'NewPassword9', confirmPassword: 'NewPassword9' }).valid,
    true
  );
});

test('sanitizeNextPath prevents open redirects and unsafe schemes', () => {
  assert.equal(sanitizeNextPath('/jobs'), '/jobs');
  assert.equal(sanitizeNextPath('/jobs/123/gaps'), '/jobs/123/gaps');
  assert.equal(sanitizeNextPath('https://evil.example'), '/dashboard');
  assert.equal(sanitizeNextPath('//evil.example/path'), '/dashboard');
  assert.equal(sanitizeNextPath('javascript:alert(1)'), '/dashboard');
  assert.equal(sanitizeNextPath(null), '/dashboard');
});

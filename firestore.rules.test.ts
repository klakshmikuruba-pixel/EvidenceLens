import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

test('firestore.rules enforces global default-deny catch-all first', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2';/);
  const catchAllIndex = rulesText.indexOf('match /{document=**}');
  const usersMatchIndex = rulesText.indexOf('match /users/{uid}');
  assert.ok(catchAllIndex > 0, 'Global catch-all rule must exist');
  assert.ok(catchAllIndex < usersMatchIndex, 'Global catch-all must appear before collection rules');
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules enforces verified email and strict UID owner isolation on users and subcollections', () => {
  assert.match(rulesText, /function isVerified\(\)\s*\{\s*return isSignedIn\(\) && request\.auth\.token\.email_verified == true;/);
  assert.match(rulesText, /function isVerifiedOwner\(uid\)\s*\{\s*return isVerified\(\) && request\.auth\.uid == uid;/);
  assert.match(rulesText, /match \/users\/\{uid\}\s*\{\s*allow get: if isVerifiedOwner\(uid\) && isValidId\(uid\);\s*allow list: if false;/);
});

test('firestore.rules covers every collection declared in firebase-blueprint.json', () => {
  const expectedSubcollections = [
    'match /users/{uid}',
    'match /resumes/{resumeId}',
    'match /evidence/{evidenceId}',
    'match /savedJobs/{jobId}',
    'match /applications/{applicationId}',
    'match /roadmaps/{roadmapId}',
    'match /activity/{activityId}',
    'match /privacyPreferences/{prefId}',
  ];

  for (const matcher of expectedSubcollections) {
    assert.ok(rulesText.includes(matcher), `Missing security rule block for ${matcher}`);
  }
  assert.equal(Object.keys(blueprint.firestore).length, expectedSubcollections.length);
});

test('firestore.rules enforces anti-shadow-field, immutability, temporal integrity, and Master Gate checks', () => {
  assert.match(rulesText, /incoming\(\)\.keys\(\)\.hasAll\(\[/);
  assert.match(rulesText, /incoming\(\)\.keys\(\)\.hasOnly\(\[/);
  assert.match(rulesText, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(/);
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.uid == existing\(\)\.uid/);
  assert.match(rulesText, /incoming\(\)\.email == existing\(\)\.email/);
  assert.match(rulesText, /data\.email == request\.auth\.token\.email/);
  assert.match(rulesText, /function hasParentProfile\(uid\)/);
  assert.match(rulesText, /allow list: if isVerifiedOwner\(uid\) && resource\.data\.uid == request\.auth\.uid;/);
});

test('firestore.rules string bounds and Phase 6 rules stay synchronized with firebase-blueprint.json', () => {
  const userProps = blueprint.entities.UserProfile.properties;
  assert.ok(rulesText.includes(`isBoundedString(data.displayName, ${userProps.displayName.minLength}, ${userProps.displayName.maxLength})`));
  assert.ok(rulesText.includes(`isBoundedString(data.email, ${userProps.email.minLength}, ${userProps.email.maxLength})`));
  assert.ok(rulesText.includes(`isBoundedString(data.targetRole, 0, ${userProps.targetRole.maxLength})`));

  const resumeProps = blueprint.entities.ResumeRecord.properties;
  assert.ok(rulesText.includes(`isBoundedString(data.fileName, ${resumeProps.fileName.minLength}, ${resumeProps.fileName.maxLength})`));
  assert.ok(rulesText.includes(`isBoundedString(data.extractedTextPreview, 0, ${resumeProps.extractedTextPreview.maxLength})`));
  assert.ok(rulesText.includes('data.fileSizeBytes <= 5242880'));

  const evidenceProps = blueprint.entities.EvidenceItem.properties;
  assert.ok(rulesText.includes(`isBoundedString(data.skill, ${evidenceProps.skill.minLength}, ${evidenceProps.skill.maxLength})`));
  assert.ok(rulesText.includes(`data.confirmationStatus in ['unreviewed', 'confirmed', 'edited']`));
  assert.ok(rulesText.includes('incoming().resumeId == existing().resumeId'));

  const savedJobProps = blueprint.entities.SavedJob.properties;
  assert.ok(rulesText.includes(`isBoundedString(data.sourceName, ${savedJobProps.sourceName.minLength}, ${savedJobProps.sourceName.maxLength})`));
  assert.ok(rulesText.includes(`isBoundedString(data.descriptionSnippet, 0, ${savedJobProps.descriptionSnippet.maxLength})`));
  assert.ok(rulesText.includes('isBoundedStringList(data.requiredSkills, 25)'));

  assert.ok(rulesText.includes("prefId == 'settings'"));
  assert.ok(rulesText.includes('function isValidPrivacyPreferences(data, uid)'));
  assert.ok(rulesText.includes('incoming().externalJobId == existing().externalJobId'));
});

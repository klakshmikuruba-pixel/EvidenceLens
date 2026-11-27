import type { EvidenceState } from '../components/ui/EvidenceStateBadge';

export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_RESUME_MIMES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;

export type AllowedResumeMime = (typeof ALLOWED_RESUME_MIMES)[number];

export type SourceSection =
  | 'technical_skills'
  | 'projects'
  | 'internships'
  | 'experience'
  | 'education'
  | 'certifications'
  | 'achievements'
  | 'manual';

export type EvidenceType =
  | 'project'
  | 'internship'
  | 'coursework'
  | 'open_source'
  | 'resume_bullet'
  | 'other';

export type ConfirmationStatus = 'unreviewed' | 'confirmed' | 'edited';

export type RetentionMode = 'structured_only' | 'include_redacted_text';

export type ExtractionMethod = 'deterministic' | 'gemini_redacted';

export const SOURCE_SECTION_LABELS: Record<SourceSection, string> = {
  technical_skills: 'Technical Skills',
  projects: 'Projects',
  internships: 'Internships',
  experience: 'Experience',
  education: 'Education',
  certifications: 'Certifications',
  achievements: 'Achievements',
  manual: 'Manual Entry',
};

export const EVIDENCE_TYPE_LABELS: Record<EvidenceType, string> = {
  project: 'Project',
  internship: 'Internship',
  coursework: 'Coursework / Education',
  open_source: 'Open Source',
  resume_bullet: 'Resume Mention',
  other: 'Other Artifact',
};

export const CONFIRMATION_STATUS_LABELS: Record<ConfirmationStatus, string> = {
  unreviewed: 'Needs review',
  confirmed: 'Confirmed',
  edited: 'Edited & saved',
};

export const EVIDENCE_CONSTRAINTS = {
  FILE_NAME_MAX: 180,
  SECTION_SUMMARY_MAX: 4000,
  EXTRACTED_TEXT_PREVIEW_MAX: 12000,
  SKILLS_MAX_ITEMS: 60,
  SKILL_NAME_MAX: 80,
  EDUCATION_MAX_ITEMS: 15,
  PROJECTS_MAX_ITEMS: 20,
  INTERNSHIPS_MAX_ITEMS: 15,
  EXPERIENCE_MAX_ITEMS: 15,
  CERTIFICATIONS_MAX_ITEMS: 20,
  ACHIEVEMENTS_MAX_ITEMS: 20,
  SECTION_ITEM_MAX_LEN: 300,
  PROJECT_NAME_MAX: 120,
  DESCRIPTION_MAX: 1500,
  EVIDENCE_URL_MAX: 500,
  EVIDENCE_TEXT_MAX: 1500,
  EXPLANATION_MAX: 600,
  REDACTION_COUNT_MAX: 500,
  ID_PATTERN: /^[a-zA-Z0-9_-]{1,128}$/,
} as const;

export interface ParsedResumeSections {
  education: string[];
  technicalSkills: string[];
  projects: string[];
  internships: string[];
  experience: string[];
  certifications: string[];
  achievements: string[];
}

export interface RedactionSummaryItem {
  type: string;
  count: number;
}

export interface ExtractedEvidenceCandidate {
  skill: string;
  sourceSection: SourceSection;
  evidenceType: EvidenceType;
  projectName: string;
  description: string;
  evidenceUrl: string;
  evidenceText: string;
  assessmentState: EvidenceState;
  assessmentExplanation: string;
}

export interface ParsedResumePayload {
  fileName: string;
  mimeType: AllowedResumeMime;
  fileSizeBytes: number;
  pageCount: number | null;
  characterCount: number;
  sections: ParsedResumeSections;
  sectionSummary: string;
  redactedText: string;
  redactions: RedactionSummaryItem[];
  totalRedactions: number;
  evidenceCandidates: ExtractedEvidenceCandidate[];
  aiUsed: boolean;
  aiStatus: 'not_requested' | 'completed' | 'unavailable' | 'error';
  aiModel: string | null;
  aiNotice: string;
  extractionMethod: ExtractionMethod;
  ocrSupported: false;
}

export interface StoredResumeRecord {
  id: string;
  uid: string;
  fileName: string;
  mimeType: AllowedResumeMime;
  fileSizeBytes: number;
  extractedSkills: string[];
  sectionSummary: string;
  education: string[];
  projects: string[];
  internships: string[];
  experience: string[];
  certifications: string[];
  achievements: string[];
  extractedTextPreview: string;
  retentionMode: RetentionMode;
  extractionMethod: ExtractionMethod;
  redactionCount: number;
  createdAt?: unknown;
}

export interface StoredEvidenceItem {
  id: string;
  uid: string;
  skill: string;
  sourceSection: SourceSection;
  evidenceType: EvidenceType;
  projectName: string;
  description: string;
  evidenceUrl: string;
  evidenceText: string;
  assessmentState: EvidenceState;
  assessmentExplanation: string;
  confirmationStatus: ConfirmationStatus;
  resumeId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EvidenceDraftInput {
  skill: string;
  sourceSection: SourceSection;
  evidenceType: EvidenceType;
  projectName: string;
  description: string;
  evidenceUrl: string;
  evidenceText: string;
  assessmentState: EvidenceState;
  assessmentExplanation: string;
  confirmationStatus: ConfirmationStatus;
  resumeId?: string;
}

const VALID_SOURCE_SECTIONS = new Set<SourceSection>([
  'technical_skills',
  'projects',
  'internships',
  'experience',
  'education',
  'certifications',
  'achievements',
  'manual',
]);

const VALID_EVIDENCE_TYPES = new Set<EvidenceType>([
  'project',
  'internship',
  'coursework',
  'open_source',
  'resume_bullet',
  'other',
]);

const VALID_STATES = new Set<EvidenceState>(['SUPPORTED', 'CLAIMED_BUT_WEAK', 'ABSENT']);

const VALID_CONFIRMATION_STATUSES = new Set<ConfirmationStatus>([
  'unreviewed',
  'confirmed',
  'edited',
]);

/**
 * Allows empty string or strictly http:/https: URLs. Blocks javascript:, data:, vbscript:, etc.
 */
export function isSafeHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  if (trimmed.length > EVIDENCE_CONSTRAINTS.EVIDENCE_URL_MAX) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeBoundedList(raw: string[], maxItems: number, maxLen: number): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const trimmed = String(item || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
    if (result.length >= maxItems) break;
  }
  return result;
}

export function sanitizeEvidenceDraft(
  input: EvidenceDraftInput
): { valid: true; data: Omit<EvidenceDraftInput, 'resumeId'> & { resumeId: string } } | { valid: false; error: string } {
  const skill = input.skill.trim();
  if (!skill) {
    return { valid: false, error: 'Skill or claim name is required.' };
  }
  if (skill.length > EVIDENCE_CONSTRAINTS.SKILL_NAME_MAX) {
    return {
      valid: false,
      error: `Skill name must be ${EVIDENCE_CONSTRAINTS.SKILL_NAME_MAX} characters or fewer.`,
    };
  }

  if (!VALID_SOURCE_SECTIONS.has(input.sourceSection)) {
    return { valid: false, error: 'Select a valid evidence source section.' };
  }
  if (!VALID_EVIDENCE_TYPES.has(input.evidenceType)) {
    return { valid: false, error: 'Select a valid evidence type.' };
  }
  if (!VALID_STATES.has(input.assessmentState)) {
    return { valid: false, error: 'Evidence state must be SUPPORTED, CLAIMED_BUT_WEAK, or ABSENT.' };
  }
  if (!VALID_CONFIRMATION_STATUSES.has(input.confirmationStatus)) {
    return { valid: false, error: 'Invalid user confirmation status.' };
  }

  const evidenceUrl = input.evidenceUrl.trim();
  if (evidenceUrl && !isSafeHttpUrl(evidenceUrl)) {
    return {
      valid: false,
      error: 'Evidence link must be a valid http:// or https:// URL (max 500 characters).',
    };
  }

  const resumeId = (input.resumeId ?? '').trim();
  if (resumeId && !EVIDENCE_CONSTRAINTS.ID_PATTERN.test(resumeId)) {
    return { valid: false, error: 'Invalid resume reference ID.' };
  }

  return {
    valid: true,
    data: {
      skill,
      sourceSection: input.sourceSection,
      evidenceType: input.evidenceType,
      projectName: input.projectName.trim().slice(0, EVIDENCE_CONSTRAINTS.PROJECT_NAME_MAX),
      description: input.description.trim().slice(0, EVIDENCE_CONSTRAINTS.DESCRIPTION_MAX),
      evidenceUrl: evidenceUrl.slice(0, EVIDENCE_CONSTRAINTS.EVIDENCE_URL_MAX),
      evidenceText: input.evidenceText.trim().slice(0, EVIDENCE_CONSTRAINTS.EVIDENCE_TEXT_MAX),
      assessmentState: input.assessmentState,
      assessmentExplanation: input.assessmentExplanation
        .trim()
        .slice(0, EVIDENCE_CONSTRAINTS.EXPLANATION_MAX),
      confirmationStatus: input.confirmationStatus,
      resumeId,
    },
  };
}

export function sanitizeResumePayloadForStorage(
  uid: string,
  parsed: ParsedResumePayload,
  retentionMode: RetentionMode
): Omit<StoredResumeRecord, 'id' | 'createdAt'> {
  const safeFileName =
    parsed.fileName.trim().slice(0, EVIDENCE_CONSTRAINTS.FILE_NAME_MAX) || 'resume';
  const safeSize = Math.min(Math.max(1, Math.trunc(parsed.fileSizeBytes)), MAX_RESUME_BYTES);
  const safeRedactionCount = Math.min(
    Math.max(0, Math.trunc(parsed.totalRedactions)),
    EVIDENCE_CONSTRAINTS.REDACTION_COUNT_MAX
  );

  return {
    uid,
    fileName: safeFileName,
    mimeType: parsed.mimeType,
    fileSizeBytes: safeSize,
    extractedSkills: sanitizeBoundedList(
      parsed.sections.technicalSkills,
      EVIDENCE_CONSTRAINTS.SKILLS_MAX_ITEMS,
      EVIDENCE_CONSTRAINTS.SKILL_NAME_MAX
    ),
    sectionSummary: parsed.sectionSummary.trim().slice(0, EVIDENCE_CONSTRAINTS.SECTION_SUMMARY_MAX),
    education: sanitizeBoundedList(
      parsed.sections.education,
      EVIDENCE_CONSTRAINTS.EDUCATION_MAX_ITEMS,
      EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
    ),
    projects: sanitizeBoundedList(
      parsed.sections.projects,
      EVIDENCE_CONSTRAINTS.PROJECTS_MAX_ITEMS,
      EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
    ),
    internships: sanitizeBoundedList(
      parsed.sections.internships,
      EVIDENCE_CONSTRAINTS.INTERNSHIPS_MAX_ITEMS,
      EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
    ),
    experience: sanitizeBoundedList(
      parsed.sections.experience,
      EVIDENCE_CONSTRAINTS.EXPERIENCE_MAX_ITEMS,
      EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
    ),
    certifications: sanitizeBoundedList(
      parsed.sections.certifications,
      EVIDENCE_CONSTRAINTS.CERTIFICATIONS_MAX_ITEMS,
      EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
    ),
    achievements: sanitizeBoundedList(
      parsed.sections.achievements,
      EVIDENCE_CONSTRAINTS.ACHIEVEMENTS_MAX_ITEMS,
      EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
    ),
    extractedTextPreview:
      retentionMode === 'include_redacted_text'
        ? parsed.redactedText.trim().slice(0, EVIDENCE_CONSTRAINTS.EXTRACTED_TEXT_PREVIEW_MAX)
        : '',
    retentionMode,
    extractionMethod: parsed.extractionMethod,
    redactionCount: safeRedactionCount,
  };
}

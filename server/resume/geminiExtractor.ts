import { GoogleGenAI, Type } from '@google/genai';
import type {
  EvidenceType,
  ExtractedEvidenceCandidate,
  ParsedResumeSections,
  SourceSection,
} from '../../src/lib/evidenceTypes.ts';
import {
  EVIDENCE_CONSTRAINTS,
  isSafeHttpUrl,
  sanitizeBoundedList,
} from '../../src/lib/evidenceTypes.ts';

const GEMINI_MODEL = 'gemini-4-hydrogen';

export interface GeminiExtractionOutcome {
  aiUsed: boolean;
  aiStatus: 'not_requested' | 'completed' | 'unavailable' | 'error';
  aiModel: string | null;
  aiNotice: string;
  sections?: ParsedResumeSections;
  evidenceCandidates?: ExtractedEvidenceCandidate[];
}

function isGeminiKeyConfigured(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length >= 16);
}

const VALID_SECTIONS = new Set<SourceSection>([
  'technical_skills',
  'projects',
  'internships',
  'experience',
  'education',
  'certifications',
  'achievements',
  'manual',
]);

const VALID_TYPES = new Set<EvidenceType>([
  'project',
  'internship',
  'coursework',
  'open_source',
  'resume_bullet',
  'other',
]);

/**
 * Optionally refines structured sections and skill evidence using Gemini strictly on
 * PII-redacted text. Never fabricates data and never masks errors or missing API keys.
 */
export async function refineResumeWithGemini(
  redactedText: string,
  useAiExtraction: boolean
): Promise<GeminiExtractionOutcome> {
  if (!useAiExtraction) {
    return {
      aiUsed: false,
      aiStatus: 'not_requested',
      aiModel: null,
      aiNotice: 'Deterministic parser used only. No external AI service was called.',
    };
  }

  if (!isGeminiKeyConfigured()) {
    return {
      aiUsed: false,
      aiStatus: 'unavailable',
      aiModel: null,
      aiNotice:
        'AI-assisted extraction was requested, but GEMINI_API_KEY is not configured on the server. Showing deterministic parser results only (no AI output fabricated).',
    };
  }

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const boundedPromptText = redactedText.slice(0, 14000);

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Analyze the following PII-redacted resume text and extract ONLY facts explicitly present in it.\n\nRESUME TEXT (PII REDACTED):\n${boundedPromptText}`,
      config: {
        systemInstruction:
          'You are a strict evidence-grounded resume parser for EvidenceLens. ' +
          'NEVER invent skills, projects, internships, experience, certifications, achievements, metrics, or links not explicitly written in the supplied text. ' +
          'Never compute an employability score or hiring prediction. ' +
          'For each skill found in the resume, quote the exact supporting sentence or bullet from the resume text verbatim. ' +
          'Classify each skill as SUPPORTED only if a project, internship, or work experience bullet shows real concrete usage of the skill; classify as CLAIMED_BUT_WEAK if it is only listed in a skills section or mentioned briefly without implementation details. ' +
          'Do not output ABSENT skills during resume extraction. Keep explanations concise and strictly factual.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            education: { type: Type.ARRAY, items: { type: Type.STRING } },
            technicalSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
            projects: { type: Type.ARRAY, items: { type: Type.STRING } },
            internships: { type: Type.ARRAY, items: { type: Type.STRING } },
            experience: { type: Type.ARRAY, items: { type: Type.STRING } },
            certifications: { type: Type.ARRAY, items: { type: Type.STRING } },
            achievements: { type: Type.ARRAY, items: { type: Type.STRING } },
            evidenceCandidates: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  skill: { type: Type.STRING },
                  sourceSection: {
                    type: Type.STRING,
                    enum: [
                      'technical_skills',
                      'projects',
                      'internships',
                      'experience',
                      'education',
                      'certifications',
                      'achievements',
                    ],
                  },
                  evidenceType: {
                    type: Type.STRING,
                    enum: ['project', 'internship', 'coursework', 'open_source', 'resume_bullet', 'other'],
                  },
                  projectName: { type: Type.STRING },
                  evidenceText: { type: Type.STRING },
                  evidenceUrl: { type: Type.STRING },
                  assessmentState: {
                    type: Type.STRING,
                    enum: ['SUPPORTED', 'CLAIMED_BUT_WEAK'],
                  },
                  assessmentExplanation: { type: Type.STRING },
                },
                required: [
                  'skill',
                  'sourceSection',
                  'evidenceType',
                  'evidenceText',
                  'assessmentState',
                  'assessmentExplanation',
                ],
              },
            },
          },
          required: [
            'education',
            'technicalSkills',
            'projects',
            'internships',
            'experience',
            'certifications',
            'achievements',
            'evidenceCandidates',
          ],
        },
      },
    });

    const rawJson = (response.text ?? '').trim();
    if (!rawJson) {
      return {
        aiUsed: false,
        aiStatus: 'error',
        aiModel: GEMINI_MODEL,
        aiNotice:
          'Gemini returned an empty response. Falling back transparently to deterministic parser results.',
      };
    }

    const parsed = JSON.parse(rawJson) as {
      education?: string[];
      technicalSkills?: string[];
      projects?: string[];
      internships?: string[];
      experience?: string[];
      certifications?: string[];
      achievements?: string[];
      evidenceCandidates?: Array<{
        skill?: string;
        sourceSection?: string;
        evidenceType?: string;
        projectName?: string;
        evidenceText?: string;
        evidenceUrl?: string;
        assessmentState?: string;
        assessmentExplanation?: string;
      }>;
    };

    const lowerRedacted = boundedPromptText.toLowerCase();

    const sections: ParsedResumeSections = {
      education: sanitizeBoundedList(
        parsed.education ?? [],
        EVIDENCE_CONSTRAINTS.EDUCATION_MAX_ITEMS,
        EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
      ),
      technicalSkills: sanitizeBoundedList(
        parsed.technicalSkills ?? [],
        EVIDENCE_CONSTRAINTS.SKILLS_MAX_ITEMS,
        EVIDENCE_CONSTRAINTS.SKILL_NAME_MAX
      ),
      projects: sanitizeBoundedList(
        parsed.projects ?? [],
        EVIDENCE_CONSTRAINTS.PROJECTS_MAX_ITEMS,
        EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
      ),
      internships: sanitizeBoundedList(
        parsed.internships ?? [],
        EVIDENCE_CONSTRAINTS.INTERNSHIPS_MAX_ITEMS,
        EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
      ),
      experience: sanitizeBoundedList(
        parsed.experience ?? [],
        EVIDENCE_CONSTRAINTS.EXPERIENCE_MAX_ITEMS,
        EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
      ),
      certifications: sanitizeBoundedList(
        parsed.certifications ?? [],
        EVIDENCE_CONSTRAINTS.CERTIFICATIONS_MAX_ITEMS,
        EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
      ),
      achievements: sanitizeBoundedList(
        parsed.achievements ?? [],
        EVIDENCE_CONSTRAINTS.ACHIEVEMENTS_MAX_ITEMS,
        EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
      ),
    };

    const seenSkills = new Set<string>();
    const evidenceCandidates: ExtractedEvidenceCandidate[] = [];

    for (const rawItem of parsed.evidenceCandidates ?? []) {
      const skill = String(rawItem.skill || '')
        .trim()
        .slice(0, EVIDENCE_CONSTRAINTS.SKILL_NAME_MAX);
      if (!skill) continue;

      // Grounding check: require skill token (or primary word) to actually appear in redacted resume text
      const primaryToken = skill.toLowerCase().split(/[\s/(]+/)[0];
      if (primaryToken.length >= 2 && !lowerRedacted.includes(primaryToken)) {
        continue;
      }

      const key = skill.toLowerCase();
      if (seenSkills.has(key)) continue;
      seenSkills.add(key);

      const sourceSection = VALID_SECTIONS.has(rawItem.sourceSection as SourceSection)
        ? (rawItem.sourceSection as SourceSection)
        : 'technical_skills';
      const evidenceType = VALID_TYPES.has(rawItem.evidenceType as EvidenceType)
        ? (rawItem.evidenceType as EvidenceType)
        : 'resume_bullet';
      const assessmentState =
        rawItem.assessmentState === 'SUPPORTED' ? 'SUPPORTED' : 'CLAIMED_BUT_WEAK';
      const rawUrl = String(rawItem.evidenceUrl || '').trim();
      const safeUrl = isSafeHttpUrl(rawUrl)
        ? rawUrl.slice(0, EVIDENCE_CONSTRAINTS.EVIDENCE_URL_MAX)
        : '';

      evidenceCandidates.push({
        skill,
        sourceSection,
        evidenceType,
        projectName: String(rawItem.projectName || '')
          .trim()
          .slice(0, EVIDENCE_CONSTRAINTS.PROJECT_NAME_MAX),
        description: '',
        evidenceUrl: safeUrl,
        evidenceText: String(rawItem.evidenceText || '')
          .trim()
          .slice(0, EVIDENCE_CONSTRAINTS.EVIDENCE_TEXT_MAX),
        assessmentState,
        assessmentExplanation: String(rawItem.assessmentExplanation || '')
          .trim()
          .slice(0, EVIDENCE_CONSTRAINTS.EXPLANATION_MAX),
      });

      if (evidenceCandidates.length >= EVIDENCE_CONSTRAINTS.SKILLS_MAX_ITEMS) break;
    }

    return {
      aiUsed: true,
      aiStatus: 'completed',
      aiModel: GEMINI_MODEL,
      aiNotice: `AI-assisted extraction ran server-side using Gemini (${GEMINI_MODEL}) on PII-redacted text only. Review and confirm all items before saving.`,
      sections,
      evidenceCandidates,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Upstream Gemini request failed.';
    return {
      aiUsed: false,
      aiStatus: 'error',
      aiModel: GEMINI_MODEL,
      aiNotice: `Gemini AI extraction failed (${reason.slice(0, 140)}). Showing deterministic parser results only (no AI output fabricated).`,
    };
  }
}

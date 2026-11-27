import { GoogleGenAI, Type } from '@google/genai';
import type {
  JobGapAnalysisResult,
  RoadmapTask,
} from '../../src/lib/phase5Types.ts';

const GEMINI_MODEL = 'gemini-4-hydrogen';

function isGeminiConfigured(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length >= 16);
}

function createGeminiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface GapCoachingOutcome {
  aiUsed: boolean;
  aiStatus: 'not_requested' | 'completed' | 'unavailable' | 'error';
  aiModel: string | null;
  aiNotice: string;
  coachingSummary: string;
  priorityActions: Array<{
    skill: string;
    gapState: 'CLAIMED_BUT_WEAK' | 'ABSENT';
    whyItMatters: string;
    concreteProjectIdea: string;
  }>;
}

/**
 * Generates strictly grounded, non-PII gap coaching using server-side Gemini.
 * Never invents skills, credentials, or employability scores.
 */
export async function generateGapCoachingWithGemini(
  analysis: JobGapAnalysisResult,
  useAi: boolean
): Promise<GapCoachingOutcome> {
  const gaps = analysis.matches.filter(
    (m) => m.state === 'CLAIMED_BUT_WEAK' || m.state === 'ABSENT'
  );

  if (!useAi) {
    return {
      aiUsed: false,
      aiStatus: 'not_requested',
      aiModel: null,
      aiNotice: 'Deterministic evidence gap matching used. No external AI service was called.',
      coachingSummary: '',
      priorityActions: [],
    };
  }

  if (gaps.length === 0) {
    return {
      aiUsed: false,
      aiStatus: 'not_requested',
      aiModel: null,
      aiNotice:
        'All extracted skills for this listing are already SUPPORTED in your Evidence Profile.',
      coachingSummary: '',
      priorityActions: [],
    };
  }

  if (!isGeminiConfigured()) {
    return {
      aiUsed: false,
      aiStatus: 'unavailable',
      aiModel: null,
      aiNotice:
        'AI gap coaching was requested, but GEMINI_API_KEY is not configured on the server. Showing deterministic gap analysis only.',
      coachingSummary: '',
      priorityActions: [],
    };
  }

  // Strictly non-PII payload: only job role/company and skill state labels
  const compactPayload = {
    jobTitle: analysis.jobTitle,
    company: analysis.company,
    supportedSkills: analysis.matches
      .filter((m) => m.state === 'SUPPORTED')
      .map((m) => m.skill),
    weakSkills: analysis.matches
      .filter((m) => m.state === 'CLAIMED_BUT_WEAK')
      .map((m) => m.skill),
    absentSkills: analysis.matches
      .filter((m) => m.state === 'ABSENT')
      .map((m) => m.skill),
  };

  try {
    const ai = createGeminiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Provide concise, practical, evidence-focused preparation advice for this real job gap breakdown:\n${JSON.stringify(
        compactPayload
      )}`,
      config: {
        systemInstruction:
          'You are an honest, practical engineering career advisor for EvidenceLens. ' +
          'ONLY reference skills explicitly listed in weakSkills or absentSkills from the input JSON. ' +
          'NEVER invent skills, NEVER output an employability score, match percentage, or hiring probability. ' +
          'Remember: ABSENT means not yet demonstrated in supplied evidence, NOT proof the candidate lacks the skill. ' +
          'Keep coachingSummary to 2-3 clear sentences and return at most 6 priorityActions with concrete, buildable project ideas.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            coachingSummary: { type: Type.STRING },
            priorityActions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  skill: { type: Type.STRING },
                  gapState: {
                    type: Type.STRING,
                    enum: ['CLAIMED_BUT_WEAK', 'ABSENT'],
                  },
                  whyItMatters: { type: Type.STRING },
                  concreteProjectIdea: { type: Type.STRING },
                },
                required: ['skill', 'gapState', 'whyItMatters', 'concreteProjectIdea'],
              },
            },
          },
          required: ['coachingSummary', 'priorityActions'],
        },
      },
    });

    const raw = (response.text ?? '').trim();
    if (!raw) {
      return {
        aiUsed: false,
        aiStatus: 'error',
        aiModel: GEMINI_MODEL,
        aiNotice: 'Gemini returned an empty coaching response. Deterministic gap breakdown remains active.',
        coachingSummary: '',
        priorityActions: [],
      };
    }

    const parsed = JSON.parse(raw) as {
      coachingSummary?: string;
      priorityActions?: Array<{
        skill?: string;
        gapState?: string;
        whyItMatters?: string;
        concreteProjectIdea?: string;
      }>;
    };

    const allowedSkillMap = new Map(
      gaps.map((g) => [g.skill.toLowerCase(), g])
    );

    const groundedActions: GapCoachingOutcome['priorityActions'] = [];
    for (const item of parsed.priorityActions || []) {
      const sk = String(item.skill || '').trim();
      const matchedGap = allowedSkillMap.get(sk.toLowerCase());
      if (!matchedGap) continue;
      groundedActions.push({
        skill: matchedGap.skill,
        gapState: matchedGap.state === 'CLAIMED_BUT_WEAK' ? 'CLAIMED_BUT_WEAK' : 'ABSENT',
        whyItMatters: String(item.whyItMatters || '').trim().slice(0, 320),
        concreteProjectIdea: String(item.concreteProjectIdea || '').trim().slice(0, 360),
      });
      if (groundedActions.length >= 6) break;
    }

    return {
      aiUsed: true,
      aiStatus: 'completed',
      aiModel: GEMINI_MODEL,
      aiNotice: `Optional explanation generated server-side with Gemini (${GEMINI_MODEL}) using non-PII skill gap summaries only.`,
      coachingSummary: String(parsed.coachingSummary || '').trim().slice(0, 600),
      priorityActions: groundedActions,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Upstream Gemini request failed.';
    return {
      aiUsed: false,
      aiStatus: 'error',
      aiModel: GEMINI_MODEL,
      aiNotice: `Gemini coaching request failed (${reason.slice(0, 140)}). Deterministic gap breakdown remains active.`,
      coachingSummary: '',
      priorityActions: [],
    };
  }
}

/**
 * Optionally enriches deterministic roadmap tasks with role-specific project descriptions
 * strictly constrained to the exact gap skills already identified.
 */
export async function tailorRoadmapTasksWithGemini(
  tasks: RoadmapTask[],
  jobTitle: string,
  company: string,
  useAi: boolean
): Promise<{
  tasks: RoadmapTask[];
  aiUsed: boolean;
  aiStatus: 'not_requested' | 'completed' | 'unavailable' | 'error';
  aiModel: string | null;
  aiNotice: string;
}> {
  if (!useAi || tasks.length === 0) {
    return {
      tasks,
      aiUsed: false,
      aiStatus: 'not_requested',
      aiModel: null,
      aiNotice: 'Deterministic job-grounded roadmap tasks generated without external AI.',
    };
  }

  if (!isGeminiConfigured()) {
    return {
      tasks,
      aiUsed: false,
      aiStatus: 'unavailable',
      aiModel: null,
      aiNotice:
        'AI roadmap tailoring was requested, but GEMINI_API_KEY is not configured on the server. Using deterministic job-grounded tasks.',
    };
  }

  try {
    const ai = createGeminiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Tailor these practical engineering roadmap tasks for the target role "${jobTitle}" at "${company}". Keep the exact same task IDs and skills:\n${JSON.stringify(
        tasks.map((t) => ({
          id: t.id,
          skill: t.skill,
          gapState: t.gapState,
          currentTitle: t.title,
        }))
      )}`,
      config: {
        systemInstruction:
          'You refine engineering study & project roadmap tasks for Indian CSE/IT students and fresh graduates. ' +
          'Keep the EXACT same id and skill values from the input array. NEVER invent new skills or scores. ' +
          'Make each task title, description, deliverable, and 3 acceptanceCriteria concrete, realistic, and verifiable in a GitHub repository.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              deliverable: { type: Type.STRING },
              acceptanceCriteria: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['id', 'title', 'description', 'deliverable', 'acceptanceCriteria'],
          },
        },
      },
    });

    const raw = (response.text ?? '').trim();
    if (!raw) {
      return {
        tasks,
        aiUsed: false,
        aiStatus: 'error',
        aiModel: GEMINI_MODEL,
        aiNotice: 'Gemini returned an empty roadmap response. Using deterministic tasks instead.',
      };
    }

    const refinements = JSON.parse(raw) as Array<{
      id?: string;
      title?: string;
      description?: string;
      deliverable?: string;
      acceptanceCriteria?: string[];
    }>;

    const byId = new Map(refinements.map((r) => [String(r.id || ''), r]));
    const merged = tasks.map((orig) => {
      const ref = byId.get(orig.id);
      if (!ref) return orig;
      const criteria = Array.isArray(ref.acceptanceCriteria)
        ? ref.acceptanceCriteria
            .map((c) => String(c || '').trim().slice(0, 220))
            .filter(Boolean)
            .slice(0, 5)
        : [];
      return {
        ...orig,
        title: String(ref.title || orig.title).trim().slice(0, 180) || orig.title,
        description:
          String(ref.description || orig.description).trim().slice(0, 850) || orig.description,
        deliverable:
          String(ref.deliverable || orig.deliverable).trim().slice(0, 380) || orig.deliverable,
        acceptanceCriteria: criteria.length > 0 ? criteria : orig.acceptanceCriteria,
      };
    });

    return {
      tasks: merged,
      aiUsed: true,
      aiStatus: 'completed',
      aiModel: GEMINI_MODEL,
      aiNotice: `Roadmap tasks tailored server-side with Gemini (${GEMINI_MODEL}) strictly for your verified job gaps.`,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Upstream Gemini request failed.';
    return {
      tasks,
      aiUsed: false,
      aiStatus: 'error',
      aiModel: GEMINI_MODEL,
      aiNotice: `Gemini roadmap tailoring failed (${reason.slice(0, 140)}). Using deterministic job-grounded tasks.`,
    };
  }
}

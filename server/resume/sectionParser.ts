import type {
  EvidenceType,
  ExtractedEvidenceCandidate,
  ParsedResumeSections,
  SourceSection,
} from '../../src/lib/evidenceTypes.ts';
import { EVIDENCE_CONSTRAINTS, sanitizeBoundedList } from '../../src/lib/evidenceTypes.ts';

interface SkillPattern {
  canonical: string;
  regex: RegExp;
}

const SKILL_PATTERNS: SkillPattern[] = [
  { canonical: 'Python', regex: /\bpython\b/i },
  { canonical: 'Java', regex: /\bjava\b(?!\s*script)/i },
  { canonical: 'JavaScript', regex: /\b(?:javascript|js|es6)\b/i },
  { canonical: 'TypeScript', regex: /\b(?:typescript|ts)\b/i },
  { canonical: 'C++', regex: /(?:^|[\s,;/|(])c\+\+(?:$|[\s,;/|).])/i },
  { canonical: 'C#', regex: /(?:^|[\s,;/|(])c#(?:$|[\s,;/|).])/i },
  { canonical: 'C', regex: /(?:^|[\s,;/|(])c(?:\s+language)?(?:$|[\s,;/|).])/ },
  { canonical: 'Go', regex: /\b(?:golang|go\s+language)\b/i },
  { canonical: 'Rust', regex: /\brust\b/i },
  { canonical: 'Kotlin', regex: /\bkotlin\b/i },
  { canonical: 'Swift', regex: /\bswift\b/i },
  { canonical: 'SQL', regex: /\bsql\b/i },
  { canonical: 'PostgreSQL', regex: /\b(?:postgresql|postgres)\b/i },
  { canonical: 'MySQL', regex: /\bmysql\b/i },
  { canonical: 'MongoDB', regex: /\bmongodb\b/i },
  { canonical: 'SQLite', regex: /\bsqlite\b/i },
  { canonical: 'Redis', regex: /\bredis\b/i },
  { canonical: 'React', regex: /\breact(?:\.?js)?\b/i },
  { canonical: 'Next.js', regex: /\bnext\.?js\b/i },
  { canonical: 'Angular', regex: /\bangular\b/i },
  { canonical: 'Vue.js', regex: /\bvue(?:\.?js)?\b/i },
  { canonical: 'HTML/CSS', regex: /\b(?:html5?|css3?)\b/i },
  { canonical: 'Tailwind CSS', regex: /\btailwind(?:\s*css)?\b/i },
  { canonical: 'Node.js', regex: /\bnode(?:\.?js)?\b/i },
  { canonical: 'Express.js', regex: /\bexpress(?:\.?js)?\b/i },
  { canonical: 'Spring Boot', regex: /\bspring\s*boot\b/i },
  { canonical: 'Django', regex: /\bdjango\b/i },
  { canonical: 'Flask', regex: /\bflask\b/i },
  { canonical: 'FastAPI', regex: /\bfastapi\b/i },
  { canonical: 'REST APIs', regex: /\brest(?:ful)?\s*apis?\b/i },
  { canonical: 'GraphQL', regex: /\bgraphql\b/i },
  { canonical: 'Docker', regex: /\bdocker\b/i },
  { canonical: 'Kubernetes', regex: /\b(?:kubernetes|k8s)\b/i },
  { canonical: 'AWS', regex: /\b(?:aws|amazon\s+web\s+services)\b/i },
  { canonical: 'Google Cloud (GCP)', regex: /\b(?:gcp|google\s+cloud)\b/i },
  { canonical: 'Azure', regex: /\bazure\b/i },
  { canonical: 'Firebase', regex: /\b(?:firebase|firestore)\b/i },
  { canonical: 'Git', regex: /\b(?:git|github|gitlab)\b/i },
  { canonical: 'Linux', regex: /\blinux\b/i },
  { canonical: 'CI/CD', regex: /\b(?:ci\/cd|github\s+actions|jenkins)\b/i },
  { canonical: 'Machine Learning', regex: /\bmachine\s+learning\b/i },
  { canonical: 'Deep Learning', regex: /\bdeep\s+learning\b/i },
  { canonical: 'PyTorch', regex: /\bpytorch\b/i },
  { canonical: 'TensorFlow', regex: /\btensorflow\b/i },
  { canonical: 'scikit-learn', regex: /\b(?:scikit-learn|sklearn)\b/i },
  { canonical: 'Pandas', regex: /\bpandas\b/i },
  { canonical: 'NumPy', regex: /\bnumpy\b/i },
  { canonical: 'Power BI', regex: /\bpower\s*bi\b/i },
  { canonical: 'Tableau', regex: /\btableau\b/i },
  { canonical: 'Data Structures & Algorithms', regex: /\b(?:data\s+structures|algorithms|dsa)\b/i },
  { canonical: 'Operating Systems', regex: /\boperating\s+systems\b/i },
  { canonical: 'Computer Networks', regex: /\bcomputer\s+networks\b/i },
  { canonical: 'DBMS', regex: /\b(?:dbms|database\s+management)\b/i },
  { canonical: 'System Design', regex: /\bsystem\s+design\b/i },
  { canonical: 'Unit Testing', regex: /\b(?:jest|pytest|junit|vitest|unit\s+test(?:ing|s)?)\b/i },
];

type SectionKey =
  | 'header'
  | 'education'
  | 'technicalSkills'
  | 'projects'
  | 'internships'
  | 'experience'
  | 'certifications'
  | 'achievements';

const SECTION_HEADING_MATCHERS: Array<{ key: SectionKey; regex: RegExp }> = [
  { key: 'education', regex: /^(?:education|academic\s+background|academics|qualifications)\s*:?$/i },
  {
    key: 'technicalSkills',
    regex: /^(?:technical\s+skills|skills|core\s+competencies|technologies|tech\s+stack|tools\s*(?:&|and)\s*technologies)\s*:?$/i,
  },
  {
    key: 'projects',
    regex: /^(?:projects|personal\s+projects|academic\s+projects|key\s+projects|selected\s+projects)\s*:?$/i,
  },
  { key: 'internships', regex: /^(?:internships?|industrial\s+training)\s*:?$/i },
  {
    key: 'experience',
    regex: /^(?:experience|work\s+experience|professional\s+experience|employment\s+history)\s*:?$/i,
  },
  {
    key: 'certifications',
    regex: /^(?:certifications?|licenses?\s*(?:&|and)\s*certifications?|courses?\s*(?:&|and)\s*certifications?|training)\s*:?$/i,
  },
  {
    key: 'achievements',
    regex: /^(?:achievements?|awards?|honors?\s*(?:&|and)\s*awards?|accomplishments?|extracurriculars?|hackathons?)\s*:?$/i,
  },
];

const ACTION_EVIDENCE_VERBS =
  /\b(built|developed|implemented|designed|engineered|architected|deployed|created|optimized|automated|integrated|migrated|reduced|improved|tested|launched|maintained|authored|trained|evaluated|configured|refactored|led|scaled|containerized)\b/i;

const OUTCOME_OR_ARTIFACT_SIGNAL =
  /(?:\b\d+(?:\.\d+)?%|\b\d+\s*(?:ms|s|sec|users|requests|req\/s|rps|endpoints|queries|records|rows|students|teams|tests)\b|https?:\/\/|github\.com\/|deployed|production|latency|throughput|accuracy|f1|rmse|ci\/cd|docker)/i;

function detectSectionHeading(line: string): SectionKey | null {
  const cleaned = line
    .replace(/^[•\-–—*#\s]+/, '')
    .replace(/[:\s]+$/, '')
    .trim();
  if (!cleaned || cleaned.length > 50) return null;
  for (const matcher of SECTION_HEADING_MATCHERS) {
    if (matcher.regex.test(cleaned)) {
      return matcher.key;
    }
  }
  return null;
}

function cleanBullet(line: string): string {
  return line
    .replace(/^[\u2022\u25CF\u25E6\u2023•\-–—*]+\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitTechnicalSkillTokens(lines: string[]): string[] {
  const tokens: string[] = [];
  for (const rawLine of lines) {
    const cleaned = cleanBullet(rawLine);
    // Strip category prefix like "Languages: Python, Java"
    const withoutLabel = cleaned.replace(/^[A-Za-z &/]{2,32}:\s*/, '');
    for (const part of withoutLabel.split(/[,|•;/]+/)) {
      const token = part.trim();
      if (token.length >= 1 && token.length <= 45) {
        tokens.push(token);
      }
    }
  }
  return tokens;
}

function toSourceSection(key: SectionKey): SourceSection {
  switch (key) {
    case 'technicalSkills':
      return 'technical_skills';
    case 'projects':
      return 'projects';
    case 'internships':
      return 'internships';
    case 'experience':
      return 'experience';
    case 'education':
      return 'education';
    case 'certifications':
      return 'certifications';
    case 'achievements':
      return 'achievements';
    default:
      return 'technical_skills';
  }
}

function toEvidenceType(section: SourceSection): EvidenceType {
  switch (section) {
    case 'projects':
      return 'project';
    case 'internships':
    case 'experience':
      return 'internship';
    case 'education':
    case 'certifications':
      return 'coursework';
    default:
      return 'resume_bullet';
  }
}

function extractFirstUrl(text: string): string {
  const match = text.match(/https?:\/\/[^\s),;]+/i);
  return match ? match[0].slice(0, EVIDENCE_CONSTRAINTS.EVIDENCE_URL_MAX) : '';
}

export interface DeterministicResumeParseResult {
  sections: ParsedResumeSections;
  sectionSummary: string;
  evidenceCandidates: ExtractedEvidenceCandidate[];
}

/**
 * Deterministically segments resume text into standard sections and links
 * detected technical skills to verbatim supporting bullets from the resume.
 */
export function parseResumeDeterministically(redactedText: string): DeterministicResumeParseResult {
  const lines = redactedText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const buckets: Record<SectionKey, string[]> = {
    header: [],
    education: [],
    technicalSkills: [],
    projects: [],
    internships: [],
    experience: [],
    certifications: [],
    achievements: [],
  };

  let currentSection: SectionKey = 'header';

  for (const line of lines) {
    const heading = detectSectionHeading(line);
    if (heading) {
      currentSection = heading;
      continue;
    }

    // Handle inline "Skills: Python, SQL, React" headings even without standalone heading line
    const inlineSkills = line.match(/^(?:technical\s+skills|skills|tech\s+stack)\s*:\s*(.+)$/i);
    if (inlineSkills) {
      buckets.technicalSkills.push(inlineSkills[1]);
      continue;
    }

    const cleaned = cleanBullet(line);
    if (cleaned) {
      buckets[currentSection].push(cleaned);
    }
  }

  // Detect skills using canonical patterns across the entire resume text AND explicit skills tokens
  const detectedCanonicalSkills = new Set<string>();
  for (const skill of SKILL_PATTERNS) {
    if (skill.regex.test(redactedText)) {
      detectedCanonicalSkills.add(skill.canonical);
    }
  }

  // Also preserve clean explicitly listed skills from the Technical Skills section
  const explicitSkillTokens = splitTechnicalSkillTokens(buckets.technicalSkills);
  for (const token of explicitSkillTokens) {
    const alreadyCovered = SKILL_PATTERNS.some(
      (p) => p.regex.test(token) && detectedCanonicalSkills.has(p.canonical)
    );
    if (!alreadyCovered && /^[A-Za-z0-9+#./\- ]{2,40}$/.test(token)) {
      detectedCanonicalSkills.add(token);
    }
  }

  const technicalSkills = sanitizeBoundedList(
    Array.from(detectedCanonicalSkills),
    EVIDENCE_CONSTRAINTS.SKILLS_MAX_ITEMS,
    EVIDENCE_CONSTRAINTS.SKILL_NAME_MAX
  );

  const sections: ParsedResumeSections = {
    education: sanitizeBoundedList(
      buckets.education,
      EVIDENCE_CONSTRAINTS.EDUCATION_MAX_ITEMS,
      EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
    ),
    technicalSkills,
    projects: sanitizeBoundedList(
      buckets.projects,
      EVIDENCE_CONSTRAINTS.PROJECTS_MAX_ITEMS,
      EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
    ),
    internships: sanitizeBoundedList(
      buckets.internships,
      EVIDENCE_CONSTRAINTS.INTERNSHIPS_MAX_ITEMS,
      EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
    ),
    experience: sanitizeBoundedList(
      buckets.experience,
      EVIDENCE_CONSTRAINTS.EXPERIENCE_MAX_ITEMS,
      EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
    ),
    certifications: sanitizeBoundedList(
      buckets.certifications,
      EVIDENCE_CONSTRAINTS.CERTIFICATIONS_MAX_ITEMS,
      EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
    ),
    achievements: sanitizeBoundedList(
      buckets.achievements,
      EVIDENCE_CONSTRAINTS.ACHIEVEMENTS_MAX_ITEMS,
      EVIDENCE_CONSTRAINTS.SECTION_ITEM_MAX_LEN
    ),
  };

  // Build deterministic evidence candidates by linking each detected skill to its strongest verbatim resume line
  const evidenceCandidates: ExtractedEvidenceCandidate[] = [];
  const appliedSectionOrder: SectionKey[] = ['projects', 'internships', 'experience'];
  const weakSectionOrder: SectionKey[] = [
    'certifications',
    'achievements',
    'education',
    'technicalSkills',
    'header',
  ];

  for (const skillName of technicalSkills) {
    const patternEntry = SKILL_PATTERNS.find(
      (p) => p.canonical.toLowerCase() === skillName.toLowerCase()
    );
    const escaped = skillName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matcher = patternEntry ? patternEntry.regex : new RegExp(`\\b${escaped}\\b`, 'i');

    let bestMatch: {
      sectionKey: SectionKey;
      line: string;
      score: number;
    } | null = null;

    // 1. Check Projects / Internships / Experience first (strongest evidence sources)
    for (const secKey of appliedSectionOrder) {
      for (const line of buckets[secKey]) {
        if (!matcher.test(line)) continue;
        let score = 1;
        if (ACTION_EVIDENCE_VERBS.test(line) && line.length >= 35) score = 2;
        if (score === 2 && OUTCOME_OR_ARTIFACT_SIGNAL.test(line)) score = 3;
        if (!bestMatch || score > bestMatch.score) {
          bestMatch = { sectionKey: secKey, line, score };
        }
      }
    }

    // 2. Otherwise fall back to Certifications / Achievements / Education / Technical Skills list
    if (!bestMatch) {
      for (const secKey of weakSectionOrder) {
        for (const line of buckets[secKey]) {
          if (!matcher.test(line)) continue;
          const score = secKey === 'technicalSkills' ? 0 : 1;
          if (!bestMatch || score > bestMatch.score) {
            bestMatch = { sectionKey: secKey, line, score };
          }
        }
      }
    }

    const sourceSection = bestMatch ? toSourceSection(bestMatch.sectionKey) : 'technical_skills';
    const evidenceText = (bestMatch?.line || `Listed under skills: ${skillName}`).slice(
      0,
      EVIDENCE_CONSTRAINTS.EVIDENCE_TEXT_MAX
    );
    const isSupported = Boolean(
      bestMatch &&
        appliedSectionOrder.includes(bestMatch.sectionKey) &&
        bestMatch.score >= 2
    );

    const assessmentState = isSupported ? 'SUPPORTED' : 'CLAIMED_BUT_WEAK';
    const assessmentExplanation = isSupported
      ? bestMatch && bestMatch.score === 3
        ? `Demonstrated in ${sourceSection.replace('_', ' ')} with specific implementation and measurable outcome/artifact.`
        : `Demonstrated in ${sourceSection.replace('_', ' ')} with concrete implementation details. Add a metric or link if true to strengthen further.`
      : `Mentioned in ${sourceSection.replace('_', ' ')} without concrete project or work implementation details yet. Link a real project or add specifics if true.`;

    evidenceCandidates.push({
      skill: skillName,
      sourceSection,
      evidenceType: toEvidenceType(sourceSection),
      projectName: '',
      description: '',
      evidenceUrl: extractFirstUrl(evidenceText),
      evidenceText,
      assessmentState,
      assessmentExplanation,
    });
  }

  const summaryParts = [
    `Skills detected: ${sections.technicalSkills.length}`,
    `Education entries: ${sections.education.length}`,
    `Projects lines: ${sections.projects.length}`,
    `Internships lines: ${sections.internships.length}`,
    `Experience lines: ${sections.experience.length}`,
    `Certifications: ${sections.certifications.length}`,
    `Achievements: ${sections.achievements.length}`,
  ];

  return {
    sections,
    sectionSummary: summaryParts.join(' · ').slice(0, EVIDENCE_CONSTRAINTS.SECTION_SUMMARY_MAX),
    evidenceCandidates,
  };
}

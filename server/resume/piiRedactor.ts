import type { RedactionSummaryItem } from '../../src/lib/evidenceTypes.ts';

export interface PiiRedactionResult {
  redactedText: string;
  redactions: RedactionSummaryItem[];
  totalRedactions: number;
}

const SECTION_HEADING_KEYWORDS =
  /\b(education|experience|internship|internships|projects|skills|technical|certifications|achievements|summary|objective|profile|publications|coursework)\b/i;

function replaceAndCount(
  text: string,
  regex: RegExp,
  placeholder: string
): { text: string; count: number } {
  let count = 0;
  const updated = text.replace(regex, () => {
    count += 1;
    return placeholder;
  });
  return { text: updated, count };
}

/**
 * Redacts personal contact details and identifiers BEFORE any optional external
 * AI service receives resume text, and before optional text preview storage.
 */
export function redactResumePii(rawText: string): PiiRedactionResult {
  let text = rawText.replace(/\r\n/g, '\n');
  const counts: Record<string, number> = {};

  const record = (type: string, count: number) => {
    if (count > 0) {
      counts[type] = (counts[type] || 0) + count;
    }
  };

  // 1. Redact candidate name heuristic on the very first non-empty header line
  // (e.g., "Ananya Sharma" or "ROHAN VERMA") when it looks like a person's name rather than a section heading.
  const lines = text.split('\n');
  for (let i = 0; i < Math.min(lines.length, 3); i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    const isLikelyName =
      /^[A-Za-z][A-Za-z.'-]{1,25}(\s+[A-Za-z][A-Za-z.'-]{1,25}){1,3}$/.test(trimmed) &&
      !SECTION_HEADING_KEYWORDS.test(trimmed) &&
      trimmed.length <= 50;
    if (isLikelyName) {
      lines[i] = '[REDACTED_NAME]';
      record('Candidate name', 1);
      break;
    }
  }
  text = lines.join('\n');

  // 2. Email addresses
  const emailRes = replaceAndCount(
    text,
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    '[REDACTED_EMAIL]'
  );
  text = emailRes.text;
  record('Email address', emailRes.count);

  // 3. Phone numbers (Indian +91 / 10-digit mobile including 5+5 spacing and standard international formats)
  const phoneRes = replaceAndCount(
    text,
    /(?:\+91[ \t.-]?)?[6-9]\d{4}[ \t.-]?\d{5}\b|(?:\+\d{1,3}[ \t.-]?)?\(?\d{3}\)?[ \t.-]?\d{3}[ \t.-]?\d{4}\b/g,
    '[REDACTED_PHONE]'
  );
  text = phoneRes.text;
  record('Phone number', phoneRes.count);

  // 4. Personal social / profile links (LinkedIn, X/Twitter, Instagram, personal handles)
  const profileLinkRes = replaceAndCount(
    text,
    /(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/in\/[^\s|,;)]+|(?:twitter|x)\.com\/[^\s|,;)]+|instagram\.com\/[^\s|,;)]+|facebook\.com\/[^\s|,;)]+)/gi,
    '[REDACTED_PROFILE_LINK]'
  );
  text = profileLinkRes.text;
  record('Personal profile link', profileLinkRes.count);

  // 5. Explicit street address lines and labeled Indian 6-digit PIN codes
  const addressRes = replaceAndCount(
    text,
    /(?:^|\n)[ \t]*(?:Address|Residence|Location)[ \t]*:[ \t]*[^\n]{4,120}/gi,
    '\nAddress: [REDACTED_ADDRESS]'
  );
  text = addressRes.text;
  record('Street / home address', addressRes.count);

  const labeledPinRes = replaceAndCount(
    text,
    /\b(?:PIN|Pincode|Pin[ \t]*Code)[ \t]*[:#-]?[ \t]*[1-9]\d{5}\b/gi,
    '[REDACTED_PINCODE]'
  );
  text = labeledPinRes.text;
  record('Postal / PIN code', labeledPinRes.count);

  // 6. Date of birth lines (single-line only — never cross newlines)
  const dobRes = replaceAndCount(
    text,
    /(?:Date[ \t]+of[ \t]+Birth|DOB)[ \t]*[:|-]?[ \t]*[A-Za-z0-9,/ \-]{4,24}/gi,
    'DOB: [REDACTED_DOB]'
  );
  text = dobRes.text;
  record('Date of birth', dobRes.count);

  const redactions: RedactionSummaryItem[] = Object.entries(counts).map(([type, count]) => ({
    type,
    count,
  }));
  const totalRedactions = redactions.reduce((acc, item) => acc + item.count, 0);

  return {
    redactedText: text.trim(),
    redactions,
    totalRedactions,
  };
}

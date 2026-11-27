import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { validateUploadedResumeFile } from './fileValidation.ts';
import { extractTextFromResumeBuffer, ResumeParseError } from './fileParser.ts';
import { redactResumePii } from './piiRedactor.ts';
import { parseResumeDeterministically } from './sectionParser.ts';
import { refineResumeWithGemini } from './geminiExtractor.ts';
import {
  isSafeHttpUrl,
  MAX_RESUME_BYTES,
  sanitizeEvidenceDraft,
  sanitizeResumePayloadForStorage,
  type ParsedResumePayload,
} from '../../src/lib/evidenceTypes.ts';

/**
 * Generates a genuine valid PDF 1.4 binary buffer containing selectable text lines
 * (or an empty page when lines is empty to simulate a scanned/image-only PDF).
 */
function buildMinimalPdfBuffer(lines: string[]): Buffer {
  const escapePdfText = (value: string) =>
    value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  let contentStream = '';
  if (lines.length > 0) {
    const ops = ['BT', '/F1 11 Tf', '50 760 Td', '14 TL'];
    lines.forEach((line, idx) => {
      if (idx === 0) {
        ops.push(`(${escapePdfText(line)}) Tj`);
      } else {
        ops.push(`T* (${escapePdfText(line)}) Tj`);
      }
    });
    ops.push('ET');
    contentStream = ops.join('\n');
  }

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'latin1')} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += obj;
  }
  const xrefStart = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

/**
 * Computes CRC-32 for building a valid ZIP/OOXML archive (DOCX) with zero external zip deps.
 */
function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Generates a genuine valid Microsoft Word OOXML (.docx) ZIP buffer containing
 * [Content_Types].xml, _rels/.rels, and word/document.xml.
 */
function buildMinimalDocxBuffer(paragraphs: string[]): Buffer {
  const xmlEscape = (text: string) =>
    text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>';

  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  const bodyXml = paragraphs
    .map((p) => `<w:p><w:r><w:t>${xmlEscape(p)}</w:t></w:r></w:p>`)
    .join('');

  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    `<w:body>${bodyXml}</w:body>` +
    '</w:document>';

  const entries = [
    { name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rels, 'utf8') },
    { name: 'word/document.xml', data: Buffer.from(documentXml, 'utf8') },
  ];

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const compressed = deflateRawSync(entry.data);
    const crc = crc32(entry.data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

const SAMPLE_RESUME_LINES = [
  'Aarav Kulkarni',
  'aarav.kulkarni@example.edu | +91 98765 43210 | linkedin.com/in/aarav-kulkarni',
  'Address: 42 MG Road, Bengaluru, PIN: 560001',
  'DOB: 14/05/2003',
  'Education',
  'B.Tech in Computer Science and Engineering, Visvesvaraya Technological University (2022 - 2026) CGPA 8.7',
  'Technical Skills',
  'Languages: Python, TypeScript, SQL',
  'Frameworks & Tools: React, Node.js, PostgreSQL, Docker, Kubernetes',
  'Projects',
  'Built a campus placement tracker using React, TypeScript, and PostgreSQL supporting 400 students and reducing query latency by 35% (https://github.com/aarav-dev/campus-tracker).',
  'Internships',
  'Software Engineering Intern at FinStack Labs: Developed REST APIs in Node.js with automated Jest unit tests covering 24 endpoints.',
  'Experience',
  'Teaching Assistant for Data Structures and Algorithms course lab sessions.',
  'Certifications',
  'AWS Certified Cloud Practitioner (2025)',
  'Achievements',
  'Finalist at Smart India Hackathon 2025 among 120 student teams.',
];

describe('Phase 3: File validation (PDF, DOCX, invalid, spoofed, empty, oversized)', () => {
  it('accepts valid PDF and DOCX files with genuine headers', () => {
    const pdfBuf = buildMinimalPdfBuffer(SAMPLE_RESUME_LINES);
    const pdfRes = validateUploadedResumeFile({
      fileName: 'aarav_resume.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuf,
    });
    assert.equal(pdfRes.valid, true);
    assert.equal(pdfRes.detectedType, 'pdf');

    const docxBuf = buildMinimalDocxBuffer(SAMPLE_RESUME_LINES);
    const docxRes = validateUploadedResumeFile({
      fileName: 'aarav_resume.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: docxBuf,
    });
    assert.equal(docxRes.valid, true);
    assert.equal(docxRes.detectedType, 'docx');
  });

  it('rejects unsupported extensions (.exe, .txt, .doc, .png)', () => {
    for (const fileName of ['malware.exe', 'notes.txt', 'legacy.doc', 'scan.png']) {
      const res = validateUploadedResumeFile({
        fileName,
        mimeType: 'application/octet-stream',
        buffer: Buffer.from('hello world content'),
      });
      assert.equal(res.valid, false);
      assert.equal(res.errorCode, 'UNSUPPORTED_TYPE');
    }
  });

  it('rejects spoofed .pdf or .docx files with wrong magic bytes', () => {
    const fakePdf = validateUploadedResumeFile({
      fileName: 'fake.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('This is plain text disguised as PDF'),
    });
    assert.equal(fakePdf.valid, false);
    assert.equal(fakePdf.errorCode, 'CORRUPTED_FILE');

    const fakeDocx = validateUploadedResumeFile({
      fileName: 'fake.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: Buffer.from('Not a zip container'),
    });
    assert.equal(fakeDocx.valid, false);
    assert.equal(fakeDocx.errorCode, 'CORRUPTED_FILE');
  });

  it('rejects 0-byte empty files and oversized (>5 MB) files', () => {
    const emptyRes = validateUploadedResumeFile({
      fileName: 'empty.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.alloc(0),
    });
    assert.equal(emptyRes.valid, false);
    assert.equal(emptyRes.errorCode, 'EMPTY_FILE');

    const oversizedBuffer = Buffer.alloc(MAX_RESUME_BYTES + 1, 0x25);
    const bigRes = validateUploadedResumeFile({
      fileName: 'huge.pdf',
      mimeType: 'application/pdf',
      buffer: oversizedBuffer,
    });
    assert.equal(bigRes.valid, false);
    assert.equal(bigRes.errorCode, 'FILE_TOO_LARGE');
  });
});

describe('Phase 3: Real PDF & DOCX parsing and unreadable/corrupted/empty error handling', () => {
  it('extracts readable text from a genuine PDF binary', async () => {
    const pdfBuf = buildMinimalPdfBuffer(SAMPLE_RESUME_LINES);
    const result = await extractTextFromResumeBuffer(pdfBuf, 'pdf');
    assert.equal(result.pageCount, 1);
    assert.match(result.text, /Aarav Kulkarni/);
    assert.match(result.text, /PostgreSQL/);
    assert.match(result.text, /Smart India Hackathon 2025/);
  });

  it('extracts readable text from a genuine DOCX binary', async () => {
    const docxBuf = buildMinimalDocxBuffer(SAMPLE_RESUME_LINES);
    const result = await extractTextFromResumeBuffer(docxBuf, 'docx');
    assert.match(result.text, /Aarav Kulkarni/);
    assert.match(result.text, /FinStack Labs/);
    assert.match(result.text, /AWS Certified Cloud Practitioner/);
  });

  it('gracefully rejects image-only/blank PDFs and explicitly states OCR is not enabled', async () => {
    const blankPdf = buildMinimalPdfBuffer([]);
    await assert.rejects(
      () => extractTextFromResumeBuffer(blankPdf, 'pdf'),
      (err: unknown) => {
        assert.ok(err instanceof ResumeParseError);
        assert.equal(err.code, 'IMAGE_ONLY_PDF');
        assert.match(err.message, /OCR/i);
        return true;
      }
    );
  });

  it('gracefully rejects corrupted PDF and corrupted DOCX files', async () => {
    const corruptedPdf = Buffer.from('%PDF-1.4\n<<<corrupted stream garbage>>>\n%%EOF', 'latin1');
    await assert.rejects(
      () => extractTextFromResumeBuffer(corruptedPdf, 'pdf'),
      (err: unknown) => {
        assert.ok(err instanceof ResumeParseError);
        assert.ok(err.code === 'CORRUPTED_FILE' || err.code === 'EMPTY_TEXT');
        return true;
      }
    );

    const corruptedZipDocx = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0xff, 0xff]);
    await assert.rejects(
      () => extractTextFromResumeBuffer(corruptedZipDocx, 'docx'),
      (err: unknown) => {
        assert.ok(err instanceof ResumeParseError);
        assert.equal(err.code, 'CORRUPTED_FILE');
        return true;
      }
    );

    const emptyDocx = buildMinimalDocxBuffer(['Hi']);
    await assert.rejects(
      () => extractTextFromResumeBuffer(emptyDocx, 'docx'),
      (err: unknown) => {
        assert.ok(err instanceof ResumeParseError);
        assert.equal(err.code, 'EMPTY_TEXT');
        return true;
      }
    );
  });
});

describe('Phase 3: PII Redaction, 7-section parsing, and evidence classification', () => {
  it('redacts candidate name, email, Indian phone, LinkedIn, address, PIN, and DOB', () => {
    const raw = SAMPLE_RESUME_LINES.join('\n');
    const result = redactResumePii(raw);

    assert.doesNotMatch(result.redactedText, /Aarav Kulkarni/);
    assert.doesNotMatch(result.redactedText, /aarav\.kulkarni@example\.edu/);
    assert.doesNotMatch(result.redactedText, /98765\s*43210/);
    assert.doesNotMatch(result.redactedText, /linkedin\.com\/in\/aarav-kulkarni/i);
    assert.doesNotMatch(result.redactedText, /42 MG Road/);
    assert.doesNotMatch(result.redactedText, /14\/05\/2003/);
    assert.match(result.redactedText, /\[REDACTED_NAME\]/);
    assert.match(result.redactedText, /\[REDACTED_EMAIL\]/);
    assert.match(result.redactedText, /\[REDACTED_PHONE\]/);
    assert.match(result.redactedText, /\[REDACTED_PROFILE_LINK\]/);
    assert.ok(result.totalRedactions >= 5);
  });

  it('extracts all 7 resume sections and classifies SUPPORTED vs CLAIMED_BUT_WEAK without inventing skills', async () => {
    const docxBuf = buildMinimalDocxBuffer(SAMPLE_RESUME_LINES);
    const extracted = await extractTextFromResumeBuffer(docxBuf, 'docx');
    const redacted = redactResumePii(extracted.text);
    const parsed = parseResumeDeterministically(redacted.redactedText);

    assert.ok(parsed.sections.education.length >= 1, 'Expected education entries');
    assert.ok(parsed.sections.technicalSkills.length >= 5, 'Expected technical skills');
    assert.ok(parsed.sections.projects.length >= 1, 'Expected projects entries');
    assert.ok(parsed.sections.internships.length >= 1, 'Expected internships entries');
    assert.ok(parsed.sections.experience.length >= 1, 'Expected experience entries');
    assert.ok(parsed.sections.certifications.length >= 1, 'Expected certifications entries');
    assert.ok(parsed.sections.achievements.length >= 1, 'Expected achievements entries');

    const bySkill = new Map(parsed.evidenceCandidates.map((c) => [c.skill, c]));

    // PostgreSQL & React were demonstrated in Projects with action verb + metric/link => SUPPORTED
    const pg = bySkill.get('PostgreSQL');
    assert.ok(pg, 'PostgreSQL should be detected');
    assert.equal(pg.assessmentState, 'SUPPORTED');
    assert.equal(pg.sourceSection, 'projects');
    assert.match(pg.evidenceText, /campus placement tracker/i);

    const node = bySkill.get('Node.js');
    assert.ok(node, 'Node.js should be detected');
    assert.equal(node.assessmentState, 'SUPPORTED');
    assert.equal(node.sourceSection, 'internships');

    // Kubernetes was only listed under Technical Skills with no project/internship usage => CLAIMED_BUT_WEAK
    const k8s = bySkill.get('Kubernetes');
    assert.ok(k8s, 'Kubernetes should be detected');
    assert.equal(k8s.assessmentState, 'CLAIMED_BUT_WEAK');
    assert.equal(k8s.sourceSection, 'technical_skills');

    // Never invent unmentioned skills (e.g., Rust or Swift are not in SAMPLE_RESUME_LINES)
    assert.equal(bySkill.has('Rust'), false);
    assert.equal(bySkill.has('Swift'), false);
  });
});

describe('Phase 3: Evidence Profile validation, URL XSS guard, retention policy & honest AI fallback', () => {
  it('validates SUPPORTED, CLAIMED_BUT_WEAK, and ABSENT entries and blocks unsafe URLs', () => {
    const validAbsent = sanitizeEvidenceDraft({
      skill: 'GraphQL',
      sourceSection: 'manual',
      evidenceType: 'other',
      projectName: '',
      description: 'Target skill to build next.',
      evidenceUrl: '',
      evidenceText: '',
      assessmentState: 'ABSENT',
      assessmentExplanation: 'Not yet demonstrated in supplied evidence.',
      confirmationStatus: 'confirmed',
    });
    assert.equal(validAbsent.valid, true);

    const xssUrl = sanitizeEvidenceDraft({
      skill: 'React',
      sourceSection: 'projects',
      evidenceType: 'project',
      projectName: 'Demo',
      description: '',
      evidenceUrl: 'javascript:alert(1)',
      evidenceText: 'Built React app',
      assessmentState: 'SUPPORTED',
      assessmentExplanation: '',
      confirmationStatus: 'edited',
    });
    assert.equal(xssUrl.valid, false);
    assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHttpUrl('data:text/html,<script>'), false);
    assert.equal(isSafeHttpUrl('https://github.com/example/repo'), true);
  });

  it('respects retentionMode when preparing Firestore resume payload', () => {
    const samplePayload: ParsedResumePayload = {
      fileName: 'resume.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 24000,
      pageCount: 1,
      characterCount: 400,
      sections: {
        education: ['B.Tech CSE'],
        technicalSkills: ['Python', 'SQL'],
        projects: ['Built API'],
        internships: [],
        experience: [],
        certifications: [],
        achievements: [],
      },
      sectionSummary: 'Skills detected: 2',
      redactedText: '[REDACTED_NAME]\nPython, SQL',
      redactions: [{ type: 'Candidate name', count: 1 }],
      totalRedactions: 1,
      evidenceCandidates: [],
      aiUsed: false,
      aiStatus: 'not_requested',
      aiModel: null,
      aiNotice: 'Deterministic parser used only.',
      extractionMethod: 'deterministic',
      ocrSupported: false,
    };

    const structuredOnly = sanitizeResumePayloadForStorage('uid_123', samplePayload, 'structured_only');
    assert.equal(structuredOnly.extractedTextPreview, '');
    assert.equal(structuredOnly.retentionMode, 'structured_only');

    const withText = sanitizeResumePayloadForStorage('uid_123', samplePayload, 'include_redacted_text');
    assert.equal(withText.extractedTextPreview, '[REDACTED_NAME]\nPython, SQL');
    assert.equal(withText.retentionMode, 'include_redacted_text');
  });

  it('does not fabricate AI extraction when GEMINI_API_KEY is unset or not requested', async () => {
    const notRequested = await refineResumeWithGemini('[REDACTED_NAME]\nPython', false);
    assert.equal(notRequested.aiUsed, false);
    assert.equal(notRequested.aiStatus, 'not_requested');

    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const unavailable = await refineResumeWithGemini('[REDACTED_NAME]\nPython', true);
      assert.equal(unavailable.aiUsed, false);
      assert.equal(unavailable.aiStatus, 'unavailable');
      assert.equal(unavailable.sections, undefined);
      assert.equal(unavailable.evidenceCandidates, undefined);
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      }
    }
  });
});

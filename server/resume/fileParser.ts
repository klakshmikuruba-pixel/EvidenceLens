import { extractText } from 'unpdf';
import mammoth from 'mammoth';

export class ResumeParseError extends Error {
  statusCode: number;
  code: 'CORRUPTED_FILE' | 'EMPTY_TEXT' | 'IMAGE_ONLY_PDF' | 'UNREADABLE_FILE';

  constructor(
    statusCode: number,
    code: 'CORRUPTED_FILE' | 'EMPTY_TEXT' | 'IMAGE_ONLY_PDF' | 'UNREADABLE_FILE',
    message: string
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface ExtractedResumeText {
  text: string;
  pageCount: number | null;
}

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractTextFromResumeBuffer(
  buffer: Buffer,
  fileType: 'pdf' | 'docx'
): Promise<ExtractedResumeText> {
  if (fileType === 'pdf') {
    let totalPages = 0;
    let combinedText = '';
    try {
      const result = await extractText(new Uint8Array(buffer), { mergePages: true });
      totalPages = typeof result.totalPages === 'number' ? result.totalPages : 0;
      combinedText = Array.isArray(result.text) ? result.text.join('\n') : String(result.text || '');
    } catch (err) {
      const detail = err instanceof Error ? err.message : '';
      if (/password/i.test(detail)) {
        throw new ResumeParseError(
          422,
          'UNREADABLE_FILE',
          'This PDF is password-protected. Remove the password and upload an unlocked PDF or DOCX file.'
        );
      }
      throw new ResumeParseError(
        422,
        'CORRUPTED_FILE',
        'Could not parse this PDF file. It appears corrupted or uses an unsupported PDF structure.'
      );
    }

    const cleaned = normalizeExtractedText(combinedText);
    const alnumCount = cleaned.replace(/[^A-Za-z0-9]/g, '').length;

    if (alnumCount < 25) {
      if (totalPages > 0) {
        throw new ResumeParseError(
          422,
          'IMAGE_ONLY_PDF',
          'No selectable text was found in this PDF. Image-only or scanned PDFs require OCR, which is not enabled in this version. Please upload a text-based PDF or a DOCX resume.'
        );
      }
      throw new ResumeParseError(
        422,
        'EMPTY_TEXT',
        'No readable resume text was extracted from this PDF. Check that the file is not blank.'
      );
    }

    return {
      text: cleaned,
      pageCount: totalPages > 0 ? totalPages : null,
    };
  }

  // DOCX extraction via mammoth
  let rawDocxText = '';
  try {
    const result = await mammoth.extractRawText({ buffer });
    rawDocxText = result.value || '';
  } catch {
    throw new ResumeParseError(
      422,
      'CORRUPTED_FILE',
      'Could not read this DOCX document. Verify that the file is a valid Word (.docx) file and not corrupted.'
    );
  }

  const cleaned = normalizeExtractedText(rawDocxText);
  const alnumCount = cleaned.replace(/[^A-Za-z0-9]/g, '').length;

  if (alnumCount < 25) {
    throw new ResumeParseError(
      422,
      'EMPTY_TEXT',
      'This DOCX file does not contain enough readable resume text. Check that the content is text rather than embedded images.'
    );
  }

  return {
    text: cleaned,
    pageCount: null,
  };
}

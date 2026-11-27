import { MAX_RESUME_BYTES, type AllowedResumeMime } from '../../src/lib/evidenceTypes.ts';

export interface FileValidationResult {
  valid: boolean;
  detectedType?: 'pdf' | 'docx';
  normalizedMime?: AllowedResumeMime;
  errorCode?: 'EMPTY_FILE' | 'FILE_TOO_LARGE' | 'UNSUPPORTED_TYPE' | 'CORRUPTED_FILE';
  errorMessage?: string;
}

const PDF_MIME = 'application/pdf';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function hasPdfMagicBytes(buffer: Buffer): boolean {
  // PDF files start with %PDF- (allow up to 16 leading whitespace/BOM bytes).
  const head = buffer.subarray(0, 24).toString('latin1');
  return head.includes('%PDF-');
}

function hasZipMagicBytes(buffer: Buffer): boolean {
  // DOCX is an OOXML ZIP container starting with PK\x03\x04 (or PK\x05\x06 / PK\x07\x08).
  if (buffer.length < 4) return false;
  return (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07) &&
    (buffer[3] === 0x04 || buffer[3] === 0x06 || buffer[3] === 0x08)
  );
}

export function validateUploadedResumeFile(input: {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}): FileValidationResult {
  const { fileName, mimeType, buffer } = input;

  if (!buffer || buffer.length === 0) {
    return {
      valid: false,
      errorCode: 'EMPTY_FILE',
      errorMessage: 'The selected file is empty (0 bytes). Upload a non-empty PDF or DOCX resume.',
    };
  }

  if (buffer.length > MAX_RESUME_BYTES) {
    return {
      valid: false,
      errorCode: 'FILE_TOO_LARGE',
      errorMessage: 'File exceeds the 5 MB limit. Export a smaller PDF or DOCX resume and try again.',
    };
  }

  const lowerName = (fileName || '').trim().toLowerCase();
  const extIsPdf = lowerName.endsWith('.pdf');
  const extIsDocx = lowerName.endsWith('.docx');

  if (!extIsPdf && !extIsDocx) {
    return {
      valid: false,
      errorCode: 'UNSUPPORTED_TYPE',
      errorMessage:
        'Only PDF (.pdf) and Microsoft Word (.docx) resumes are supported. Legacy .doc, images, and other file types are not accepted.',
    };
  }

  const normalizedIncomingMime = (mimeType || '').toLowerCase().trim();
  const acceptablePdfMimes = new Set([PDF_MIME, 'application/x-pdf', 'application/octet-stream', '']);
  const acceptableDocxMimes = new Set([
    DOCX_MIME,
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream',
    '',
  ]);

  if (extIsPdf) {
    if (!acceptablePdfMimes.has(normalizedIncomingMime)) {
      return {
        valid: false,
        errorCode: 'UNSUPPORTED_TYPE',
        errorMessage: 'File MIME type does not match a valid PDF document.',
      };
    }
    if (!hasPdfMagicBytes(buffer)) {
      return {
        valid: false,
        errorCode: 'CORRUPTED_FILE',
        errorMessage:
          'This file has a .pdf extension but does not contain a valid PDF header. It may be corrupted or mislabeled.',
      };
    }
    return {
      valid: true,
      detectedType: 'pdf',
      normalizedMime: PDF_MIME,
    };
  }

  if (!acceptableDocxMimes.has(normalizedIncomingMime)) {
    return {
      valid: false,
      errorCode: 'UNSUPPORTED_TYPE',
      errorMessage: 'File MIME type does not match a valid DOCX document.',
    };
  }
  if (!hasZipMagicBytes(buffer)) {
    return {
      valid: false,
      errorCode: 'CORRUPTED_FILE',
      errorMessage:
        'This file has a .docx extension but is not a valid Word OOXML archive. It may be corrupted or an unsupported legacy .doc file.',
    };
  }

  return {
    valid: true,
    detectedType: 'docx',
    normalizedMime: DOCX_MIME,
  };
}

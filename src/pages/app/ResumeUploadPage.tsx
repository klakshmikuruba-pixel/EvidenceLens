import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button, LinkButton } from '../../components/ui/Button';
import { EvidenceStateBadge } from '../../components/ui/EvidenceStateBadge';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import {
  SOURCE_SECTION_LABELS,
  type ParsedResumePayload,
  type RetentionMode,
  type StoredResumeRecord,
} from '../../lib/evidenceTypes';
import {
  deleteStoredResume,
  formatFirestoreTimestamp,
  saveParsedResumeAndEvidence,
  subscribeToUserResumes,
} from '../../lib/evidenceStore';
import {
  fetchResumeApiHealth,
  uploadAndParseResume,
  validateClientResumeFile,
  type ApiHealthInfo,
} from '../../lib/resumeApi';
import { subscribeToPrivacyPreferences } from '../../lib/privacyStore';

type UploadStage = 'idle' | 'validating' | 'parsing' | 'review' | 'saving' | 'saved';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ResumeUploadPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [storedResumes, setStoredResumes] = useState<StoredResumeRecord[]>([]);
  const [resumesLoading, setResumesLoading] = useState(true);
  const [resumesError, setResumesError] = useState<string | null>(null);
  const [apiHealth, setApiHealth] = useState<ApiHealthInfo | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [useAiExtraction, setUseAiExtraction] = useState(false);
  const [retentionMode, setRetentionMode] = useState<RetentionMode>('structured_only');
  const [replaceExisting, setReplaceExisting] = useState(true);

  const [stage, setStage] = useState<UploadStage>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [parsedResult, setParsedResult] = useState<ParsedResumePayload | null>(null);
  const [selectedCandidateIndices, setSelectedCandidateIndices] = useState<number[]>([]);
  const [showRedactedText, setShowRedactedText] = useState(false);

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleteLinkedEvidence, setDeleteLinkedEvidence] = useState(true);

  useEffect(() => {
    void fetchResumeApiHealth().then(setApiHealth);
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    setResumesLoading(true);
    setResumesError(null);
    const unsub = subscribeToUserResumes(
      user.uid,
      (records) => {
        setStoredResumes(records);
        setResumesLoading(false);
      },
      (err) => {
        setResumesError(err.message);
        setResumesLoading(false);
      }
    );
    let appliedInitialPrefs = false;
    const unsubPrefs = subscribeToPrivacyPreferences(
      user.uid,
      (prefs) => {
        if (!appliedInitialPrefs) {
          appliedInitialPrefs = true;
          setRetentionMode(prefs.defaultResumeRetention);
          setUseAiExtraction(prefs.allowAiProcessingByDefault);
        }
      },
      () => {}
    );
    return () => {
      unsub();
      unsubPrefs();
    };
  }, [user?.uid]);

  function handleFilePicked(file: File | null) {
    setErrorMessage(null);
    setSuccessMessage(null);
    setParsedResult(null);
    setSelectedCandidateIndices([]);
    setStage('idle');

    if (!file) {
      setSelectedFile(null);
      return;
    }

    const check = validateClientResumeFile(file);
    if (!check.valid) {
      setSelectedFile(null);
      setErrorMessage(check.error || 'Unsupported file.');
      return;
    }

    setSelectedFile(file);
  }

  function onFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    handleFilePicked(file);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0] ?? null;
    handleFilePicked(file);
  }

  async function handleParseResume() {
    if (!user) return;
    const check = validateClientResumeFile(selectedFile);
    if (!check.valid || !selectedFile) {
      setErrorMessage(check.error || 'Select a valid PDF or DOCX resume.');
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);
    setStage('validating');

    try {
      const idToken = await user.getIdToken(false);
      setStage('parsing');
      const parsed = await uploadAndParseResume({
        file: selectedFile,
        idToken,
        useAiExtraction,
      });

      setParsedResult(parsed);
      setSelectedCandidateIndices(parsed.evidenceCandidates.map((_, idx) => idx));
      setStage('review');
    } catch (err) {
      setStage('idle');
      setErrorMessage(err instanceof Error ? err.message : 'Unable to parse resume.');
    }
  }

  function toggleCandidate(index: number) {
    setSelectedCandidateIndices((prev) =>
      prev.includes(index) ? prev.filter((item) => item !== index) : [...prev, index]
    );
  }

  async function handleSaveToFirestore() {
    if (!user || !parsedResult) return;
    setErrorMessage(null);
    setStage('saving');

    try {
      const selectedCandidates = parsedResult.evidenceCandidates.filter((_, idx) =>
        selectedCandidateIndices.includes(idx)
      );

      const { importedCount } = await saveParsedResumeAndEvidence({
        uid: user.uid,
        parsed: parsedResult,
        selectedCandidates,
        retentionMode,
        replaceExistingResumes: replaceExisting && storedResumes.length > 0,
        replaceResumeLinkedEvidence: replaceExisting && storedResumes.length > 0,
      });

      setStage('saved');
      setSuccessMessage(
        `Saved structured resume metadata and ${importedCount} skill evidence item${
          importedCount === 1 ? '' : 's'
        } to your private Firestore profile. Review and confirm them on your Evidence Profile.`
      );
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (err) {
      setStage('review');
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to save resume records to Cloud Firestore.'
      );
    }
  }

  async function handleDeleteResume(resumeId: string) {
    if (!user) return;
    setDeletingId(resumeId);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const { deletedEvidenceCount } = await deleteStoredResume({
        uid: user.uid,
        resumeId,
        alsoDeleteLinkedEvidence: deleteLinkedEvidence,
      });
      setDeleteConfirmId(null);
      setSuccessMessage(
        deleteLinkedEvidence
          ? `Deleted stored resume record and ${deletedEvidenceCount} linked resume-extracted evidence item${
              deletedEvidenceCount === 1 ? '' : 's'
            }.`
          : 'Deleted stored resume record. Your Evidence Profile entries were kept.'
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to delete resume record.');
    } finally {
      setDeletingId(null);
    }
  }

  const latestResume = storedResumes[0] ?? null;

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-blue-700">Phase 3 · Resume Parsing</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Resume Upload
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Upload a text-based PDF or DOCX resume (up to 5 MB). EvidenceLens extracts sections and
            skill evidence quotes for your review before saving anything to your Evidence Profile.
          </p>
        </div>
        <LinkButton to="/evidence-profile" variant="secondary" size="md">
          Open Evidence Profile
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </LinkButton>
      </header>

      {/* Privacy & Retention Policy Disclosure */}
      <NoticeBanner variant="info" title="Privacy, storage, and OCR disclosure">
        <ul className="list-disc pl-4 space-y-1 text-xs sm:text-sm text-slate-700">
          <li>
            <strong>No permanent raw file storage:</strong> Your uploaded PDF/DOCX binary is parsed
            in server memory and discarded immediately after extraction—never written to permanent
            file storage.
          </li>
          <li>
            <strong>PII redaction before AI:</strong> Emails, phone numbers, personal links,
            addresses, and detected header names are redacted before optional Gemini processing or
            redacted text review.
          </li>
          <li>
            <strong>Text-based resumes only (no OCR):</strong> Scanned or image-only PDFs are not
            supported and will be rejected with an actionable error.
          </li>
        </ul>
      </NoticeBanner>

      {errorMessage && (
        <NoticeBanner variant="error" title="Resume upload error">
          {errorMessage}
        </NoticeBanner>
      )}

      {successMessage && (
        <NoticeBanner variant="success" title="Saved to Cloud Firestore">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{successMessage}</span>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => navigate('/evidence-profile')}
            >
              Review Evidence Profile
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </NoticeBanner>
      )}

      {/* Upload & Processing Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={onDrop}
          className={`rounded-xl border-2 border-dashed p-6 sm:p-8 text-center transition-colors ${
            dragActive
              ? 'border-blue-600 bg-blue-50/50'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
          }`}
        >
          <input
            ref={fileInputRef}
            id="resume-file-input"
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={onFileInputChange}
            className="sr-only"
          />

          <div className="mx-auto flex max-w-md flex-col items-center space-y-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-blue-700">
              <Upload className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900">
                {selectedFile ? selectedFile.name : 'Choose or drop your resume file'}
              </p>
              <p className="text-xs text-slate-600">
                {selectedFile
                  ? `${formatBytes(selectedFile.size)} · Ready to extract`
                  : 'Accepted formats: .pdf or .docx · Maximum size: 5 MB'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => fileInputRef.current?.click()}
                disabled={stage === 'parsing' || stage === 'saving'}
              >
                {selectedFile ? 'Choose Different File' : 'Select PDF or DOCX'}
              </Button>
              {selectedFile && (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => void handleParseResume()}
                  disabled={stage === 'parsing' || stage === 'saving'}
                >
                  {stage === 'parsing' || stage === 'validating' ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Extracting &amp; Redacting...
                    </>
                  ) : (
                    'Parse Resume'
                  )}
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Processing Options */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 border-t border-slate-200 pt-5">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-slate-900">Extraction method</p>
            <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
              <input
                id="toggle-ai-extraction"
                type="checkbox"
                checked={useAiExtraction}
                onChange={(e) => setUseAiExtraction(e.target.checked)}
                disabled={stage === 'parsing' || stage === 'saving'}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              <span className="space-y-0.5">
                <span className="font-medium text-slate-900 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                  Use Gemini AI on PII-redacted text (optional)
                </span>
                <span className="block text-xs text-slate-600">
                  Off by default (uses deterministic parser only). When enabled, only redacted text
                  is sent server-side to Gemini.{' '}
                  {apiHealth && !apiHealth.aiConfigured
                    ? 'Server note: GEMINI_API_KEY is not configured; parser will stay deterministic.'
                    : ''}
                </span>
              </span>
            </label>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-slate-900">Storage retention policy</p>
            <div className="space-y-1.5 text-xs sm:text-sm text-slate-700">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="radio"
                  name="retention-mode"
                  value="structured_only"
                  checked={retentionMode === 'structured_only'}
                  onChange={() => setRetentionMode('structured_only')}
                  disabled={stage === 'saving'}
                  className="mt-1 h-4 w-4 border-slate-300 text-blue-700"
                />
                <span>
                  <strong className="text-slate-900">Structured metadata only (default)</strong> —
                  stores extracted sections and skills without saving full resume text.
                </span>
              </label>
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="radio"
                  name="retention-mode"
                  value="include_redacted_text"
                  checked={retentionMode === 'include_redacted_text'}
                  onChange={() => setRetentionMode('include_redacted_text')}
                  disabled={stage === 'saving'}
                  className="mt-1 h-4 w-4 border-slate-300 text-blue-700"
                />
                <span>
                  <strong className="text-slate-900">Include PII-redacted text preview</strong> —
                  keeps redacted extracted text in your private Firestore document for later review.
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* Live Progress Indicator */}
        {(stage === 'validating' || stage === 'parsing' || stage === 'saving') && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-sm text-blue-900"
          >
            <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
            <span>
              {stage === 'validating'
                ? 'Validating file format and size...'
                : stage === 'parsing'
                  ? 'Extracting text from file, redacting PII, and structuring sections...'
                  : 'Saving verified records to Cloud Firestore...'}
            </span>
          </div>
        )}
      </section>

      {/* Review Parsed Results Before Saving */}
      {parsedResult && (
        <section className="rounded-xl border border-blue-200 bg-white p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-blue-700">Step 2 · Review before saving</p>
              <h2 className="text-lg font-bold text-slate-950">
                Extracted Resume Summary: {parsedResult.fileName}
              </h2>
              <p className="text-xs text-slate-600">
                {formatBytes(parsedResult.fileSizeBytes)}
                {parsedResult.pageCount ? ` · ${parsedResult.pageCount} page(s)` : ''} ·{' '}
                {parsedResult.characterCount.toLocaleString()} characters extracted ·{' '}
                {parsedResult.sectionSummary}
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
              <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>
                {parsedResult.totalRedactions} PII item{parsedResult.totalRedactions === 1 ? '' : 's'}{' '}
                redacted
              </span>
            </div>
          </div>

          {/* AI & Redaction Transparency */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1 text-xs">
              <p className="font-semibold text-slate-900">AI Processing Disclosure</p>
              <p className="text-slate-700 leading-relaxed">{parsedResult.aiNotice}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1 text-xs">
              <p className="font-semibold text-slate-900">PII Redaction Summary</p>
              {parsedResult.redactions.length > 0 ? (
                <p className="text-slate-700 leading-relaxed">
                  Redacted:{' '}
                  {parsedResult.redactions.map((r) => `${r.count} ${r.type}`).join(', ')}.
                </p>
              ) : (
                <p className="text-slate-700">
                  No standard personal contact patterns (email, phone, LinkedIn, address) were
                  detected in the extracted text.
                </p>
              )}
            </div>
          </div>

          {/* 7 Extracted Sections */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {(
              [
                { label: 'Technical Skills', items: parsedResult.sections.technicalSkills },
                { label: 'Education', items: parsedResult.sections.education },
                { label: 'Projects', items: parsedResult.sections.projects },
                { label: 'Internships', items: parsedResult.sections.internships },
                { label: 'Experience', items: parsedResult.sections.experience },
                { label: 'Certifications', items: parsedResult.sections.certifications },
                { label: 'Achievements', items: parsedResult.sections.achievements },
              ] as const
            ).map((group) => (
              <div key={group.label} className="rounded-lg border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">{group.label}</h3>
                  <span className="font-mono text-xs text-slate-500">{group.items.length}</span>
                </div>
                {group.items.length === 0 ? (
                  <p className="text-xs text-slate-500">None detected in this section.</p>
                ) : (
                  <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4 max-h-44 overflow-y-auto">
                    {group.items.map((line, i) => (
                      <li key={`${group.label}-${i}`} className="leading-relaxed">
                        {line}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>

          {/* Collapsible Extracted Redacted Text Review */}
          <div className="rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setShowRedactedText((prev) => !prev)}
              aria-expanded={showRedactedText}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <span>Inspect PII-redacted extracted text ({parsedResult.redactedText.length} chars)</span>
              {showRedactedText ? (
                <ChevronUp className="h-4 w-4 text-slate-500" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden="true" />
              )}
            </button>
            {showRedactedText && (
              <pre className="border-t border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 whitespace-pre-wrap font-mono max-h-72 overflow-y-auto">
                {parsedResult.redactedText}
              </pre>
            )}
          </div>

          {/* Evidence Candidates Selection */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-950">
                  Skill Evidence Candidates ({selectedCandidateIndices.length} of{' '}
                  {parsedResult.evidenceCandidates.length} selected)
                </h3>
                <p className="text-xs text-slate-600">
                  Uncheck anything inaccurate. All imported entries start as &ldquo;Needs review&rdquo;
                  so you can edit or confirm them on your Evidence Profile.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setSelectedCandidateIndices(parsedResult.evidenceCandidates.map((_, i) => i))
                  }
                >
                  Select all
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedCandidateIndices([])}
                >
                  Clear all
                </Button>
              </div>
            </div>

            {parsedResult.evidenceCandidates.length === 0 ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                No technical skills were automatically matched from this resume. You can still save
                the parsed sections and add skill evidence manually on your Evidence Profile.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                {parsedResult.evidenceCandidates.map((cand, idx) => {
                  const checked = selectedCandidateIndices.includes(idx);
                  return (
                    <label
                      key={`${cand.skill}-${idx}`}
                      className={`flex items-start gap-3 rounded-lg border p-3.5 cursor-pointer transition-colors ${
                        checked
                          ? 'border-blue-200 bg-blue-50/30'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCandidate(idx)}
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-700"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-950">{cand.skill}</span>
                          <EvidenceStateBadge state={cand.assessmentState} />
                          <span className="text-xs text-slate-500">
                            Source: {SOURCE_SECTION_LABELS[cand.sourceSection]}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 italic border-l-2 border-slate-300 pl-2.5">
                          &ldquo;{cand.evidenceText}&rdquo;
                        </p>
                        <p className="text-xs text-slate-600">{cand.assessmentExplanation}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {storedResumes.length > 0 && (
            <label className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/60 p-3.5 text-xs sm:text-sm text-amber-950 cursor-pointer">
              <input
                type="checkbox"
                checked={replaceExisting}
                onChange={(e) => setReplaceExisting(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-amber-400 text-blue-700"
              />
              <span>
                <strong>Replace my previously saved resume record</strong> and its resume-extracted
                evidence entries (manual entries you added yourself are always kept).
              </span>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => {
                setParsedResult(null);
                setStage('idle');
              }}
              disabled={stage === 'saving'}
            >
              Discard Draft
            </Button>
            <Button
              type="button"
              variant="primary"
              size="lg"
              onClick={() => void handleSaveToFirestore()}
              disabled={stage === 'saving'}
            >
              {stage === 'saving' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Saving...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Save to Evidence Profile
                </>
              )}
            </Button>
          </div>
        </section>
      )}

      {/* Stored Resumes in Firestore */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-slate-950">Stored Resume Record</h2>
            <p className="text-xs text-slate-600">
              Stored privately in Cloud Firestore under{' '}
              <span className="font-mono">users/{user?.uid}/resumes</span>.
            </p>
          </div>
          {latestResume && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              Replace Resume
            </Button>
          )}
        </div>

        {resumesError && (
          <NoticeBanner variant="error" title="Could not read stored resumes">
            {resumesError}
          </NoticeBanner>
        )}

        {resumesLoading ? (
          <div className="flex items-center gap-2.5 py-6 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
            <span>Loading stored resume metadata...</span>
          </div>
        ) : storedResumes.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600 space-y-1">
            <p className="font-medium text-slate-900">No resume saved yet</p>
            <p className="text-xs">
              Upload a PDF or DOCX resume above to extract structured sections and populate your{' '}
              <Link to="/evidence-profile" className="font-medium text-blue-700 underline">
                Evidence Profile
              </Link>
              .
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {storedResumes.map((rec) => (
              <div
                key={rec.id}
                className="rounded-lg border border-slate-200 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 shrink-0">
                      <FileText className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-semibold text-slate-950 truncate">{rec.fileName}</p>
                      <p className="text-xs text-slate-600">
                        {rec.mimeType === 'application/pdf' ? 'PDF' : 'DOCX'} ·{' '}
                        {formatBytes(rec.fileSizeBytes)} · Saved{' '}
                        {formatFirestoreTimestamp(rec.createdAt)}
                      </p>
                      <p className="text-xs text-slate-500">
                        Parser:{' '}
                        {rec.extractionMethod === 'gemini_redacted'
                          ? 'Gemini AI (redacted text)'
                          : 'Deterministic parser'}{' '}
                        · Retention:{' '}
                        {rec.retentionMode === 'include_redacted_text'
                          ? 'Structured + PII-redacted text'
                          : 'Structured metadata only'}{' '}
                        · {rec.redactionCount} PII redaction(s)
                      </p>
                    </div>
                  </div>

                  {deleteConfirmId === rec.id ? (
                    <div className="w-full rounded-lg border border-red-200 bg-red-50/70 p-3.5 space-y-3">
                      <p className="text-xs font-medium text-red-900">
                        Delete &ldquo;{rec.fileName}&rdquo; from Cloud Firestore?
                      </p>
                      <label className="flex items-center gap-2 text-xs text-red-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={deleteLinkedEvidence}
                          onChange={(e) => setDeleteLinkedEvidence(e.target.checked)}
                          className="h-4 w-4 rounded border-red-300 text-red-700"
                        />
                        <span>
                          Also delete skill evidence entries extracted from this resume (manual
                          entries are untouched).
                        </span>
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={deletingId === rec.id}
                          onClick={() => void handleDeleteResume(rec.id)}
                        >
                          {deletingId === rec.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          Confirm Delete
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={deletingId === rec.id}
                          onClick={() => setDeleteConfirmId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteConfirmId(rec.id)}
                      aria-label={`Delete resume ${rec.fileName}`}
                    >
                      <Trash2 className="h-4 w-4 text-red-700" aria-hidden="true" />
                      <span className="text-red-700">Delete</span>
                    </Button>
                  )}
                </div>

                {rec.sectionSummary && (
                  <p className="text-xs text-slate-600 border-t border-slate-100 pt-2.5">
                    {rec.sectionSummary}
                  </p>
                )}

                {rec.extractedSkills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {rec.extractedSkills.slice(0, 18).map((sk) => (
                      <span
                        key={sk}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-700"
                      >
                        {sk}
                      </span>
                    ))}
                    {rec.extractedSkills.length > 18 && (
                      <span className="text-xs text-slate-500 self-center">
                        +{rec.extractedSkills.length - 18} more
                      </span>
                    )}
                  </div>
                )}

                {rec.extractedTextPreview && (
                  <details className="rounded-md border border-slate-200 bg-slate-50 text-xs">
                    <summary className="cursor-pointer px-3 py-2 font-medium text-slate-700">
                      View stored PII-redacted text preview
                    </summary>
                    <pre className="border-t border-slate-200 p-3 whitespace-pre-wrap font-mono text-slate-700 max-h-56 overflow-y-auto">
                      {rec.extractedTextPreview}
                    </pre>
                  </details>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

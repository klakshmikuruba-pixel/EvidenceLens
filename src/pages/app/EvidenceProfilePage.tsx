import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  ExternalLink,
  FileUp,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button, LinkButton } from '../../components/ui/Button';
import {
  EvidenceStateBadge,
  type EvidenceState,
} from '../../components/ui/EvidenceStateBadge';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import {
  CONFIRMATION_STATUS_LABELS,
  EVIDENCE_CONSTRAINTS,
  EVIDENCE_TYPE_LABELS,
  SOURCE_SECTION_LABELS,
  isSafeHttpUrl,
  type ConfirmationStatus,
  type EvidenceDraftInput,
  type EvidenceType,
  type SourceSection,
  type StoredEvidenceItem,
  type StoredResumeRecord,
} from '../../lib/evidenceTypes';
import {
  confirmEvidenceItem,
  createManualEvidenceItem,
  deleteEvidenceItem,
  formatFirestoreTimestamp,
  subscribeToUserEvidence,
  subscribeToUserResumes,
  updateEvidenceItem,
} from '../../lib/evidenceStore';

type FilterTab = 'ALL' | EvidenceState | 'UNREVIEWED';

interface FormDraftState {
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

const EMPTY_DRAFT: FormDraftState = {
  skill: '',
  sourceSection: 'manual',
  evidenceType: 'project',
  projectName: '',
  description: '',
  evidenceUrl: '',
  evidenceText: '',
  assessmentState: 'SUPPORTED',
  assessmentExplanation: '',
};

const SOURCE_SECTION_OPTIONS: SourceSection[] = [
  'manual',
  'projects',
  'internships',
  'experience',
  'education',
  'certifications',
  'achievements',
  'technical_skills',
];

const EVIDENCE_TYPE_OPTIONS: EvidenceType[] = [
  'project',
  'internship',
  'coursework',
  'open_source',
  'resume_bullet',
  'other',
];

const EVIDENCE_STATE_OPTIONS: Array<{ value: EvidenceState; label: string; hint: string }> = [
  {
    value: 'SUPPORTED',
    label: 'SUPPORTED',
    hint: 'Demonstrated through concrete project, internship, coursework, or verifiable artifact.',
  },
  {
    value: 'CLAIMED_BUT_WEAK',
    label: 'CLAIMED_BUT_WEAK',
    hint: 'Mentioned or listed, but supporting specifics or verifiable evidence are thin.',
  },
  {
    value: 'ABSENT',
    label: 'ABSENT',
    hint: 'Not demonstrated in supplied evidence yet (does not imply you lack the skill).',
  },
];

function confirmationBadgeClasses(status: ConfirmationStatus): string {
  switch (status) {
    case 'confirmed':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'edited':
      return 'border-blue-200 bg-blue-50 text-blue-800';
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700';
  }
}

export function EvidenceProfilePage() {
  const { user } = useAuth();

  const [items, setItems] = useState<StoredEvidenceItem[]>([]);
  const [resumes, setResumes] = useState<StoredResumeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeFilter, setActiveFilter] = useState<FilterTab>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [showAddForm, setShowAddForm] = useState(false);
  const [addDraft, setAddDraft] = useState<FormDraftState>(EMPTY_DRAFT);
  const [addSubmitting, setAddSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<FormDraftState>(EMPTY_DRAFT);
  const [editSubmitting, setEditSubmitting] = useState(false);

  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    setLoading(true);
    setLoadError(null);

    const unsubEvidence = subscribeToUserEvidence(
      user.uid,
      (records) => {
        setItems(records);
        setLoading(false);
      },
      (err) => {
        setLoadError(err.message);
        setLoading(false);
      }
    );

    const unsubResumes = subscribeToUserResumes(
      user.uid,
      (records) => {
        setResumes(records);
      },
      () => {
        // Non-blocking: resume lookup is only used to show linked filename labels.
      }
    );

    return () => {
      unsubEvidence();
      unsubResumes();
    };
  }, [user?.uid]);

  const resumeNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of resumes) {
      map.set(r.id, r.fileName);
    }
    return map;
  }, [resumes]);

  const counts = useMemo(() => {
    let supported = 0;
    let weak = 0;
    let absent = 0;
    let unreviewed = 0;
    let reviewed = 0;

    for (const item of items) {
      if (item.assessmentState === 'SUPPORTED') supported += 1;
      else if (item.assessmentState === 'CLAIMED_BUT_WEAK') weak += 1;
      else if (item.assessmentState === 'ABSENT') absent += 1;

      if (item.confirmationStatus === 'unreviewed') unreviewed += 1;
      else reviewed += 1;
    }

    return { supported, weak, absent, unreviewed, reviewed, total: items.length };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (activeFilter === 'UNREVIEWED' && item.confirmationStatus !== 'unreviewed') {
        return false;
      }
      if (
        activeFilter !== 'ALL' &&
        activeFilter !== 'UNREVIEWED' &&
        item.assessmentState !== activeFilter
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        item.skill,
        item.projectName,
        item.evidenceText,
        item.description,
        item.assessmentExplanation,
        SOURCE_SECTION_LABELS[item.sourceSection] ?? item.sourceSection,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, activeFilter, searchQuery]);

  function startEdit(item: StoredEvidenceItem) {
    setActionError(null);
    setActionSuccess(null);
    setDeleteConfirmId(null);
    setEditingId(item.id);
    setEditDraft({
      skill: item.skill,
      sourceSection: item.sourceSection,
      evidenceType: item.evidenceType,
      projectName: item.projectName,
      description: item.description,
      evidenceUrl: item.evidenceUrl,
      evidenceText: item.evidenceText,
      assessmentState: item.assessmentState,
      assessmentExplanation: item.assessmentExplanation,
    });
  }

  async function handleAddSubmit(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    setActionError(null);
    setActionSuccess(null);

    if (addDraft.evidenceUrl.trim() && !isSafeHttpUrl(addDraft.evidenceUrl)) {
      setActionError('Evidence link must start with http:// or https://.');
      return;
    }

    setAddSubmitting(true);
    try {
      const payload: EvidenceDraftInput = {
        ...addDraft,
        confirmationStatus: 'confirmed',
      };
      await createManualEvidenceItem(user.uid, payload);
      setAddDraft(EMPTY_DRAFT);
      setShowAddForm(false);
      setActionSuccess(`Added "${addDraft.skill.trim()}" to your Evidence Profile.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save skill evidence.');
    } finally {
      setAddSubmitting(false);
    }
  }

  async function handleEditSubmit(event: FormEvent, evidenceId: string) {
    event.preventDefault();
    if (!user) return;
    setActionError(null);
    setActionSuccess(null);

    if (editDraft.evidenceUrl.trim() && !isSafeHttpUrl(editDraft.evidenceUrl)) {
      setActionError('Evidence link must start with http:// or https://.');
      return;
    }

    setEditSubmitting(true);
    try {
      await updateEvidenceItem(user.uid, evidenceId, {
        ...editDraft,
        confirmationStatus: 'edited',
      });
      setEditingId(null);
      setActionSuccess(`Updated "${editDraft.skill.trim()}" in Cloud Firestore.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update evidence entry.');
    } finally {
      setEditSubmitting(false);
    }
  }

  async function handleConfirmItem(item: StoredEvidenceItem) {
    if (!user) return;
    setActionError(null);
    setActionSuccess(null);
    setConfirmingId(item.id);
    try {
      await confirmEvidenceItem(user.uid, item.id);
      setActionSuccess(`Confirmed "${item.skill}" as accurate.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to confirm evidence entry.');
    } finally {
      setConfirmingId(null);
    }
  }

  async function handleDeleteItem(item: StoredEvidenceItem) {
    if (!user) return;
    setActionError(null);
    setActionSuccess(null);
    setDeletingId(item.id);
    try {
      await deleteEvidenceItem(user.uid, item.id);
      setDeleteConfirmId(null);
      if (editingId === item.id) {
        setEditingId(null);
      }
      setActionSuccess(`Deleted "${item.skill}" from your Evidence Profile.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete evidence entry.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-blue-700">Phase 3 · Evidence Profile</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Evidence Profile
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Review, confirm, edit, or add skill claims backed by your real projects, internships,
            and resume excerpts. EvidenceLens never invents skills or assigns a resume score.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <LinkButton to="/resume-upload" variant="secondary" size="md">
            <FileUp className="h-4 w-4" aria-hidden="true" />
            {resumes.length > 0 ? 'Manage Resume' : 'Upload Resume'}
          </LinkButton>
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={() => {
              setActionError(null);
              setActionSuccess(null);
              setShowAddForm((prev) => !prev);
            }}
          >
            {showAddForm ? (
              <>
                <X className="h-4 w-4" aria-hidden="true" />
                Close Form
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Skill / Evidence
              </>
            )}
          </Button>
        </div>
      </header>

      {/* Evidence State Meaning & Non-Fabrication Disclosure */}
      <NoticeBanner variant="info" title="How evidence states work">
        <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
          Every claim uses one of three states: <strong>SUPPORTED</strong> (demonstrated with
          specifics in projects, internships, or artifacts), <strong>CLAIMED_BUT_WEAK</strong>{' '}
          (listed or mentioned without concrete details), or <strong>ABSENT</strong> (not
          demonstrated in your supplied evidence—never interpreted as proof that you lack the
          skill). Add or edit entries only with facts you can genuinely back up.
        </p>
      </NoticeBanner>

      {/* Real Firestore Counts — Zero Fabricated Scores */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-emerald-200 bg-white p-4 space-y-1">
          <p className="font-mono text-[11px] font-medium text-emerald-800">SUPPORTED</p>
          <p className="text-2xl font-bold text-slate-950">{counts.supported}</p>
          <p className="text-xs text-slate-500">Backed by concrete evidence</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-white p-4 space-y-1">
          <p className="font-mono text-[11px] font-medium text-amber-800">CLAIMED_BUT_WEAK</p>
          <p className="text-2xl font-bold text-slate-950">{counts.weak}</p>
          <p className="text-xs text-slate-500">Needs stronger specifics</p>
        </div>
        <div className="rounded-xl border border-red-200 bg-white p-4 space-y-1">
          <p className="font-mono text-[11px] font-medium text-red-800">ABSENT</p>
          <p className="text-2xl font-bold text-slate-950">{counts.absent}</p>
          <p className="text-xs text-slate-500">Not in supplied evidence</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
          <p className="text-xs font-medium text-slate-600">Review status</p>
          <p className="text-2xl font-bold text-slate-950">
            {counts.reviewed}
            <span className="text-sm font-normal text-slate-500"> / {counts.total}</span>
          </p>
          <p className="text-xs text-slate-500">
            {counts.unreviewed > 0
              ? `${counts.unreviewed} awaiting confirmation`
              : 'All entries reviewed'}
          </p>
        </div>
      </section>

      {loadError && (
        <NoticeBanner variant="error" title="Could not read Evidence Profile">
          {loadError}
        </NoticeBanner>
      )}

      {actionError && (
        <NoticeBanner variant="error" title="Action failed">
          {actionError}
        </NoticeBanner>
      )}

      {actionSuccess && (
        <NoticeBanner variant="success" title="Saved">
          {actionSuccess}
        </NoticeBanner>
      )}

      {/* Add Manual Skill / Evidence Form */}
      {showAddForm && (
        <section className="rounded-xl border border-blue-200 bg-white p-6 space-y-5">
          <div className="space-y-1 border-b border-slate-200 pb-4">
            <h2 className="text-base font-semibold text-slate-950">
              Add Skill or Evidence Claim
            </h2>
            <p className="text-xs text-slate-600">
              Record a skill you can demonstrate (SUPPORTED or CLAIMED_BUT_WEAK) or track a target
              skill not yet shown in your resume (ABSENT). Add only accurate, verifiable details.
            </p>
          </div>

          <form onSubmit={(e) => void handleAddSubmit(e)} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="add-skill" className="block text-xs font-semibold text-slate-800">
                  Skill or claim name *
                </label>
                <input
                  id="add-skill"
                  type="text"
                  required
                  maxLength={EVIDENCE_CONSTRAINTS.SKILL_NAME_MAX}
                  value={addDraft.skill}
                  onChange={(e) => setAddDraft((d) => ({ ...d, skill: e.target.value }))}
                  placeholder="e.g., PostgreSQL, React, Docker, System Design"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="add-state" className="block text-xs font-semibold text-slate-800">
                  Evidence state *
                </label>
                <select
                  id="add-state"
                  value={addDraft.assessmentState}
                  onChange={(e) =>
                    setAddDraft((d) => ({
                      ...d,
                      assessmentState: e.target.value as EvidenceState,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {EVIDENCE_STATE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500">
                  {EVIDENCE_STATE_OPTIONS.find((o) => o.value === addDraft.assessmentState)?.hint}
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="add-section" className="block text-xs font-semibold text-slate-800">
                  Source section
                </label>
                <select
                  id="add-section"
                  value={addDraft.sourceSection}
                  onChange={(e) =>
                    setAddDraft((d) => ({ ...d, sourceSection: e.target.value as SourceSection }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {SOURCE_SECTION_OPTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {SOURCE_SECTION_LABELS[sec]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="add-type" className="block text-xs font-semibold text-slate-800">
                  Evidence type
                </label>
                <select
                  id="add-type"
                  value={addDraft.evidenceType}
                  onChange={(e) =>
                    setAddDraft((d) => ({ ...d, evidenceType: e.target.value as EvidenceType }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {EVIDENCE_TYPE_OPTIONS.map((type) => (
                    <option key={type} value={type}>
                      {EVIDENCE_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="add-project" className="block text-xs font-semibold text-slate-800">
                  Project or role name (optional)
                </label>
                <input
                  id="add-project"
                  type="text"
                  maxLength={EVIDENCE_CONSTRAINTS.PROJECT_NAME_MAX}
                  value={addDraft.projectName}
                  onChange={(e) => setAddDraft((d) => ({ ...d, projectName: e.target.value }))}
                  placeholder="e.g., Campus Placement Portal"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="add-url" className="block text-xs font-semibold text-slate-800">
                  Verifiable artifact URL (optional)
                </label>
                <input
                  id="add-url"
                  type="url"
                  maxLength={EVIDENCE_CONSTRAINTS.EVIDENCE_URL_MAX}
                  value={addDraft.evidenceUrl}
                  onChange={(e) => setAddDraft((d) => ({ ...d, evidenceUrl: e.target.value }))}
                  placeholder="https://github.com/username/project"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="add-quote" className="block text-xs font-semibold text-slate-800">
                Supporting text or resume excerpt
              </label>
              <textarea
                id="add-quote"
                rows={2}
                maxLength={EVIDENCE_CONSTRAINTS.EVIDENCE_TEXT_MAX}
                value={addDraft.evidenceText}
                onChange={(e) => setAddDraft((d) => ({ ...d, evidenceText: e.target.value }))}
                placeholder="Paste the exact resume sentence or concrete description of how you used this skill (add only if true)."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="add-desc" className="block text-xs font-semibold text-slate-800">
                  Additional context (optional)
                </label>
                <textarea
                  id="add-desc"
                  rows={2}
                  maxLength={EVIDENCE_CONSTRAINTS.DESCRIPTION_MAX}
                  value={addDraft.description}
                  onChange={(e) => setAddDraft((d) => ({ ...d, description: e.target.value }))}
                  placeholder="Optional details about scope, outcomes, or next artifact to build."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="add-explain" className="block text-xs font-semibold text-slate-800">
                  State rationale (optional)
                </label>
                <textarea
                  id="add-explain"
                  rows={2}
                  maxLength={EVIDENCE_CONSTRAINTS.EXPLANATION_MAX}
                  value={addDraft.assessmentExplanation}
                  onChange={(e) =>
                    setAddDraft((d) => ({ ...d, assessmentExplanation: e.target.value }))
                  }
                  placeholder="Why this claim is SUPPORTED, CLAIMED_BUT_WEAK, or ABSENT."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => {
                  setShowAddForm(false);
                  setAddDraft(EMPTY_DRAFT);
                }}
                disabled={addSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="md" disabled={addSubmitting}>
                {addSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Saving...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Save Evidence Entry
                  </>
                )}
              </Button>
            </div>
          </form>
        </section>
      )}

      {/* Filter Tabs & Search */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter evidence">
            {(
              [
                { id: 'ALL', label: `All (${counts.total})` },
                { id: 'SUPPORTED', label: `SUPPORTED (${counts.supported})` },
                { id: 'CLAIMED_BUT_WEAK', label: `CLAIMED_BUT_WEAK (${counts.weak})` },
                { id: 'ABSENT', label: `ABSENT (${counts.absent})` },
                { id: 'UNREVIEWED', label: `Needs review (${counts.unreviewed})` },
              ] as const
            ).map((tab) => {
              const active = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveFilter(tab.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search skills, quotes, projects..."
              aria-label="Search evidence entries"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
        </div>

        {/* Evidence Items List */}
        {loading ? (
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
            <span>Loading your Evidence Profile from Cloud Firestore...</span>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-4">
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="text-base font-semibold text-slate-950">
                Your Evidence Profile is empty
              </h2>
              <p className="text-sm text-slate-600">
                Upload a PDF or DOCX resume to extract skill evidence for review, or add your first
                skill claim manually.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <LinkButton to="/resume-upload" variant="primary" size="md">
                <FileUp className="h-4 w-4" aria-hidden="true" />
                Upload Resume
              </LinkButton>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setShowAddForm(true)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Skill Manually
              </Button>
            </div>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            No evidence entries match the current filter or search query.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredItems.map((item) => {
              const isEditing = editingId === item.id;
              const isDeletingConfirm = deleteConfirmId === item.id;
              const linkedResumeName = item.resumeId ? resumeNameById.get(item.resumeId) : null;
              const safeUrl =
                item.evidenceUrl && isSafeHttpUrl(item.evidenceUrl) ? item.evidenceUrl : '';

              return (
                <article
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => void handleEditSubmit(e, item.id)}
                      className="space-y-4"
                    >
                      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                        <h3 className="text-sm font-semibold text-slate-950">
                          Edit Evidence Entry: {item.skill}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-slate-800">
                            Skill or claim name *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={EVIDENCE_CONSTRAINTS.SKILL_NAME_MAX}
                            value={editDraft.skill}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, skill: e.target.value }))
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-slate-800">
                            Evidence state *
                          </label>
                          <select
                            value={editDraft.assessmentState}
                            onChange={(e) =>
                              setEditDraft((d) => ({
                                ...d,
                                assessmentState: e.target.value as EvidenceState,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
                          >
                            {EVIDENCE_STATE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-slate-800">
                            Source section
                          </label>
                          <select
                            value={editDraft.sourceSection}
                            onChange={(e) =>
                              setEditDraft((d) => ({
                                ...d,
                                sourceSection: e.target.value as SourceSection,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
                          >
                            {SOURCE_SECTION_OPTIONS.map((sec) => (
                              <option key={sec} value={sec}>
                                {SOURCE_SECTION_LABELS[sec]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-slate-800">
                            Evidence type
                          </label>
                          <select
                            value={editDraft.evidenceType}
                            onChange={(e) =>
                              setEditDraft((d) => ({
                                ...d,
                                evidenceType: e.target.value as EvidenceType,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
                          >
                            {EVIDENCE_TYPE_OPTIONS.map((type) => (
                              <option key={type} value={type}>
                                {EVIDENCE_TYPE_LABELS[type]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-slate-800">
                            Project or role name
                          </label>
                          <input
                            type="text"
                            maxLength={EVIDENCE_CONSTRAINTS.PROJECT_NAME_MAX}
                            value={editDraft.projectName}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, projectName: e.target.value }))
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-slate-800">
                            Artifact URL
                          </label>
                          <input
                            type="url"
                            maxLength={EVIDENCE_CONSTRAINTS.EVIDENCE_URL_MAX}
                            value={editDraft.evidenceUrl}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, evidenceUrl: e.target.value }))
                            }
                            placeholder="https://..."
                            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-800">
                          Supporting text / resume excerpt
                        </label>
                        <textarea
                          rows={2}
                          maxLength={EVIDENCE_CONSTRAINTS.EVIDENCE_TEXT_MAX}
                          value={editDraft.evidenceText}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, evidenceText: e.target.value }))
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-slate-800">
                            Additional context
                          </label>
                          <textarea
                            rows={2}
                            maxLength={EVIDENCE_CONSTRAINTS.DESCRIPTION_MAX}
                            value={editDraft.description}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, description: e.target.value }))
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-slate-800">
                            State rationale
                          </label>
                          <textarea
                            rows={2}
                            maxLength={EVIDENCE_CONSTRAINTS.EXPLANATION_MAX}
                            value={editDraft.assessmentExplanation}
                            onChange={(e) =>
                              setEditDraft((d) => ({
                                ...d,
                                assessmentExplanation: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => setEditingId(null)}
                          disabled={editSubmitting}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" variant="primary" size="sm" disabled={editSubmitting}>
                          {editSubmitting ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              Saving...
                            </>
                          ) : (
                            'Save Changes'
                          )}
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold text-slate-950">{item.skill}</h3>
                            <EvidenceStateBadge state={item.assessmentState} />
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${confirmationBadgeClasses(
                                item.confirmationStatus
                              )}`}
                            >
                              {CONFIRMATION_STATUS_LABELS[item.confirmationStatus]}
                            </span>
                          </div>

                          <p className="text-xs text-slate-600">
                            Section: <strong>{SOURCE_SECTION_LABELS[item.sourceSection]}</strong> ·
                            Type: <strong>{EVIDENCE_TYPE_LABELS[item.evidenceType]}</strong>
                            {item.projectName ? ` · Project/Role: ${item.projectName}` : ''}
                            {linkedResumeName ? ` · From resume: ${linkedResumeName}` : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {item.confirmationStatus === 'unreviewed' && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={confirmingId === item.id}
                              onClick={() => void handleConfirmItem(item)}
                            >
                              {confirmingId === item.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                              )}
                              Confirm
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => startEdit(item)}
                            aria-label={`Edit ${item.skill}`}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setDeleteConfirmId((prev) => (prev === item.id ? null : item.id))
                            }
                            aria-label={`Delete ${item.skill}`}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                            <span className="text-red-700">Delete</span>
                          </Button>
                        </div>
                      </div>

                      {item.evidenceText && (
                        <blockquote className="border-l-2 border-slate-300 bg-slate-50/70 px-3 py-2 text-xs sm:text-sm text-slate-800 italic rounded-r-md">
                          &ldquo;{item.evidenceText}&rdquo;
                        </blockquote>
                      )}

                      {item.description && (
                        <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                          {item.description}
                        </p>
                      )}

                      {item.assessmentExplanation && (
                        <p className="text-xs text-slate-600">
                          <span className="font-medium text-slate-800">Assessment note:</span>{' '}
                          {item.assessmentExplanation}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                        <div className="flex flex-wrap items-center gap-3">
                          <span>Created: {formatFirestoreTimestamp(item.createdAt)}</span>
                          <span>Updated: {formatFirestoreTimestamp(item.updatedAt)}</span>
                        </div>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-blue-700 hover:text-blue-900 underline"
                          >
                            <span>View artifact</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>

                      {isDeletingConfirm && (
                        <div className="rounded-lg border border-red-200 bg-red-50/70 p-3 flex flex-wrap items-center justify-between gap-3">
                          <p className="text-xs font-medium text-red-900">
                            Permanently delete &ldquo;{item.skill}&rdquo; from your Evidence Profile?
                          </p>
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="danger"
                              size="sm"
                              disabled={deletingId === item.id}
                              onClick={() => void handleDeleteItem(item)}
                            >
                              {deletingId === item.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                'Confirm Delete'
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={deletingId === item.id}
                              onClick={() => setDeleteConfirmId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

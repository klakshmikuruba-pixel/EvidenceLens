import { useState } from 'react';
import { ArrowRight, CheckSquare, FileText, Globe } from 'lucide-react';
import { EvidenceStateBadge, type EvidenceState } from '../ui/EvidenceStateBadge';

type PreviewTab = 'evidence' | 'roadmap' | 'attribution';

interface IllustrativeSkillRow {
  skill: string;
  state: EvidenceState;
  evidenceNote: string;
  nextStep: string;
}

const ILLUSTRATIVE_SKILLS: IllustrativeSkillRow[] = [
  {
    skill: 'Java & REST APIs',
    state: 'SUPPORTED',
    evidenceNote: 'Quoted from Projects: Built a Spring Boot API with PostgreSQL pagination and unit tests.',
    nextStep: 'Keep repository link reachable and document error-handling trade-offs.',
  },
  {
    skill: 'SQL Indexing & Joins',
    state: 'CLAIMED_BUT_WEAK',
    evidenceNote: 'Listed under Skills ("MySQL, SQL"), but no project bullet describes schema design or queries.',
    nextStep: 'Add concrete schema/query details only if true, or attach a documented SQL project.',
  },
  {
    skill: 'Docker & Containerization',
    state: 'ABSENT',
    evidenceNote: 'Not demonstrated in the supplied resume or submitted artifacts.',
    nextStep: 'Complete a practical mini-project containerizing an existing API with health checks.',
  },
];

export function WorkspacePreview() {
  const [activeTab, setActiveTab] = useState<PreviewTab>('evidence');

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">
            Illustrative workspace preview · Sample structure only (no live job data)
          </p>
          <p className="text-sm font-semibold text-slate-900">
            Evidence-to-Opportunity Loop — Backend Engineering Role Example
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Preview views"
          className="inline-flex max-w-full overflow-x-auto items-center gap-1 rounded-lg bg-slate-200/70 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'evidence'}
            onClick={() => setActiveTab('evidence')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'evidence'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            Skill Evidence
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'roadmap'}
            onClick={() => setActiveTab('roadmap')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'roadmap'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            Action Roadmap
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'attribution'}
            onClick={() => setActiveTab('attribution')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'attribution'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            Source Attribution
          </button>
        </div>
      </div>

      <div className="p-5 sm:p-6">
        {activeTab === 'evidence' && (
          <div className="space-y-4" role="tabpanel" aria-label="Skill Evidence">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>Classification model: three explicit states · zero employability score</span>
              <span className="font-mono tabular-nums text-slate-600">
                1 supported · 1 weak · 1 absent
              </span>
            </div>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
              {ILLUSTRATIVE_SKILLS.map((row) => (
                <div key={row.skill} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{row.skill}</span>
                    <EvidenceStateBadge state={row.state} />
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed">{row.evidenceNote}</p>
                  <p className="text-xs text-slate-500">
                    <span className="font-medium text-slate-700">Recommended action:</span>{' '}
                    {row.nextStep}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'roadmap' && (
          <div className="space-y-4" role="tabpanel" aria-label="Action Roadmap">
            <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <CheckSquare className="mt-0.5 h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-slate-900">
                  Illustrative Task: Containerize a REST API with PostgreSQL and Health Checks
                </p>
                <p className="text-xs text-slate-500">
                  Target gap: Docker &amp; Containerization · Status: ABSENT in supplied evidence
                </p>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Write a multi-stage Dockerfile and Compose configuration for an existing API,
                  document local startup commands in a README, and submit the public repository link
                  for reassessment.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-4 space-y-1.5">
                <p className="text-xs font-medium text-slate-500">Acceptance criteria</p>
                <ul className="space-y-1 text-sm text-slate-700 list-disc pl-4">
                  <li>Reproducible container build via single command</li>
                  <li>Documented environment variable template</li>
                  <li>Verified health endpoint response screenshot or test log</li>
                </ul>
              </div>
              <div className="rounded-lg border border-slate-200 p-4 space-y-1.5">
                <p className="text-xs font-medium text-slate-500">Evidence reassessment rule</p>
                <p className="text-sm text-slate-700 leading-relaxed">
                  Checking off a task does not automatically mark a skill as mastered. Attach a
                  repository or project artifact so EvidenceLens can re-evaluate your evidence
                  state transparently.
                </p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'attribution' && (
          <div className="space-y-4" role="tabpanel" aria-label="Source Attribution">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Globe className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
                  <span>Transparent Job Counts</span>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Live searches always separate provider-reported totals, API-returned listings,
                  post-filter results, and deduplicated unique listings—paired with provider name
                  and retrieval timestamp.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <FileText className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
                  <span>Direct Employer Links Only</span>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  EvidenceLens never invents job postings, salaries, or application URLs. Every
                  Apply button links directly to the verified source listing, and unavailable
                  providers show an honest status message.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
              <span className="font-mono">
                Format: Provider · Returned count · Deduplicated count · Retrieved timestamp
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                Connected in Phase 4 <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

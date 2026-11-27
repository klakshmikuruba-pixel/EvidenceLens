import { ArrowRight } from 'lucide-react';
import { PublicLayout } from '../components/layout/PublicLayout';
import { LinkButton } from '../components/ui/Button';
import { EvidenceStateBadge } from '../components/ui/EvidenceStateBadge';

const WORKFLOW_STAGES = [
  {
    step: '01',
    title: 'Verify your account and set your career target',
    detail:
      'Create an account with email verification, then choose whether you are looking for an internship, fresher role, or entry-level engineering position, along with preferred locations and remote preferences.',
  },
  {
    step: '02',
    title: 'Build your Evidence Profile from a resume or manually',
    detail:
      'Upload a PDF or DOCX resume to extract sections and technical claims—or skip resume upload and add projects, internships, and repository links manually. You can edit or correct every extracted skill.',
  },
  {
    step: '03',
    title: 'Explore live jobs and company openings',
    detail:
      'Search connected, permitted job providers by role, company, location, or job type. EvidenceLens deduplicates listings, displays retrieval timestamps, and attributes every count directly to its source.',
  },
  {
    step: '04',
    title: 'Inspect job-specific skill gaps without black-box scores',
    detail:
      'For any selected job, EvidenceLens maps required skills against your evidence into SUPPORTED, CLAIMED_BUT_WEAK, or ABSENT—explaining why each classification occurred without claiming a hiring probability.',
  },
  {
    step: '05',
    title: 'Execute a practical roadmap and submit new evidence',
    detail:
      'Follow concrete tasks grounded in the selected role, learn using official documentation and attributed videos, submit your finished repository or project artifact, and trigger reassessment.',
  },
];

export function HowItWorksPage() {
  return (
    <PublicLayout>
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8 space-y-4">
          <p className="text-sm font-medium text-blue-700">How EvidenceLens Works</p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
            From real job requirements to verifiable project proof
          </h1>
          <p className="text-base leading-relaxed text-slate-600">
            EvidenceLens is built around a transparent loop: real job listings define the skills
            needed, deterministic rules evaluate what your supplied artifacts actually prove, and
            practical build tasks help you close real gaps.
          </p>
        </div>
      </section>

      <section className="border-b border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8 space-y-6">
          {WORKFLOW_STAGES.map((stage) => (
            <div
              key={stage.step}
              className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col gap-3 sm:flex-row sm:gap-6"
            >
              <span className="font-mono text-sm font-semibold text-blue-700 tabular-nums shrink-0">
                {stage.step}
              </span>
              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-950">{stage.title}</h2>
                <p className="text-sm leading-relaxed text-slate-600">{stage.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-white">
        <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8 space-y-8">
          <div className="space-y-2">
            <h2 className="text-2xl font-bold tracking-tight text-slate-950">
              How skill evidence states are defined
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              EvidenceLens strictly separates mentioning a skill in a keyword list from proving it
              in projects or work experience.
            </p>
          </div>

          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
            <div className="p-5 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1 max-w-2xl">
                <EvidenceStateBadge state="SUPPORTED" />
                <p className="text-sm text-slate-600 leading-relaxed pt-1">
                  Concrete project, work, or submitted artifact text demonstrates practical
                  application of the skill (implementation details, outcomes, or verifiable links).
                </p>
              </div>
            </div>
            <div className="p-5 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1 max-w-2xl">
                <EvidenceStateBadge state="CLAIMED_BUT_WEAK" />
                <p className="text-sm text-slate-600 leading-relaxed pt-1">
                  The skill appears in a skills list or brief mention, but lacks concrete project
                  context showing how you applied it. Advice focuses on strengthening true
                  evidence—never fabricating claims.
                </p>
              </div>
            </div>
            <div className="p-5 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1 max-w-2xl">
                <EvidenceStateBadge state="ABSENT" />
                <p className="text-sm text-slate-600 leading-relaxed pt-1">
                  Not demonstrated in the supplied evidence. This does not mean you do not know the
                  skill—only that your current resume or profile has not provided evidence for it
                  yet.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <LinkButton to="/signup" variant="primary" size="lg">
              Create your account
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </LinkButton>
            <LinkButton to="/privacy" variant="secondary" size="lg">
              Review data &amp; privacy practices
            </LinkButton>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}

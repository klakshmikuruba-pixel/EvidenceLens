import { ArrowRight } from 'lucide-react';
import { PublicLayout } from '../components/layout/PublicLayout';
import { LinkButton } from '../components/ui/Button';

export function CollegesPage() {
  return (
    <PublicLayout>
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8 space-y-4">
          <p className="text-sm font-medium text-blue-700">For Colleges &amp; Placement Cells</p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
            Evidence-first career preparation for CSE and IT departments
          </h1>
          <p className="text-base leading-relaxed text-slate-600">
            Help students transition from listing buzzwords on resumes to demonstrating real
            engineering work aligned with current role requirements.
          </p>
        </div>
      </section>

      <section className="border-b border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-2.5">
            <h2 className="text-base font-semibold text-slate-950">
              Discourage resume keyword stuffing
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Because EvidenceLens grades skills by project and experience evidence rather than raw
              keyword presence, students learn why concrete deliverables matter more than padded
              skill lists.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-2.5">
            <h2 className="text-base font-semibold text-slate-950">
              Structured project roadmaps
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Mentors and placement coordinators can guide students toward role-relevant capstone
              and mini-project deliverables with clear acceptance criteria and official
              documentation references.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-2.5">
            <h2 className="text-base font-semibold text-slate-950">
              Transparent, non-discriminatory guidance
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              EvidenceLens refuses to generate opaque employability scores or predict hiring
              outcomes. Feedback stays focused strictly on what a student&apos;s supplied artifacts
              currently demonstrate.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-2.5">
            <h2 className="text-base font-semibold text-slate-950">
              Student-owned privacy controls
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Each student controls their own verified account, PII redaction runs before AI text
              explanations, and students can delete resumes, evidence, or accounts at any time.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-white">
        <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-slate-950">
              Evaluate the student workflow directly
            </h2>
            <p className="text-sm text-slate-600">
              Create an account to walk through onboarding, evidence profiling, and roadmap tools.
            </p>
          </div>
          <LinkButton to="/signup" variant="primary" size="lg">
            Get Started
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </LinkButton>
        </div>
      </section>
    </PublicLayout>
  );
}

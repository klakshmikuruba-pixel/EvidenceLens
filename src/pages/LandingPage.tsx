import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Building2,
  Compass,
  FileCheck2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { PublicLayout } from '../components/layout/PublicLayout';
import { LinkButton } from '../components/ui/Button';
import { EvidenceStateBadge } from '../components/ui/EvidenceStateBadge';
import { WorkspacePreview } from '../components/landing/WorkspacePreview';

const LOOP_STEPS = [
  {
    number: '01',
    title: 'Real Job Listings',
    description:
      'Search internships and entry-level roles from permitted job data providers with source attribution, freshness status, and transparent counts.',
  },
  {
    number: '02',
    title: 'Required Skills Extraction',
    description:
      'Inspect the concrete technical stack and responsibilities requested by each role instead of guessing from vague job titles.',
  },
  {
    number: '03',
    title: 'Evidence-Based Gap Analysis',
    description:
      'Compare role requirements against your resume and projects using three clear states: SUPPORTED, CLAIMED_BUT_WEAK, or ABSENT.',
  },
  {
    number: '04',
    title: 'Practical Roadmap & Reassessment',
    description:
      'Close gaps through buildable deliverables and verified documentation or video resources, then submit new proof to update your profile.',
  },
];

export function LandingPage() {
  return (
    <PublicLayout>
      {/* Hero */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <div className="max-w-3xl space-y-5">
            <p className="text-sm font-medium text-blue-700">
              For Indian CSE/IT students, internship seekers, and fresh graduates
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-slate-950 leading-[1.16] sm:text-5xl lg:text-[3.25rem] lg:leading-[1.12]">
              Find real opportunities. Understand your evidence. Build what moves you forward.
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
              EvidenceLens connects live job requirements to the skills you can actually prove
              through projects and experience—replacing opaque resume scores with honest gap
              analysis and buildable career roadmaps.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <LinkButton to="/signup" variant="primary" size="lg">
                Get Started
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </LinkButton>
              <LinkButton to="/how-it-works" variant="secondary" size="lg">
                See How It Works
              </LinkButton>
              <Link
                to="/login"
                className="px-3 py-2.5 text-sm font-medium text-slate-700 hover:text-slate-950"
              >
                Already have an account? Log in
              </Link>
            </div>
          </div>

          <div className="mt-12 lg:mt-14">
            <WorkspacePreview />
          </div>
        </div>
      </section>

      {/* Evidence-to-Opportunity Loop */}
      <section className="border-b border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-2xl space-y-3">
            <h2 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              The Evidence-to-Opportunity Loop
            </h2>
            <p className="text-base leading-relaxed text-slate-600">
              Keyword scanners reward stuffing skills onto a resume without verifying whether you
              have built anything with them. EvidenceLens focuses strictly on demonstrable proof.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {LOOP_STEPS.map((step) => (
              <div
                key={step.number}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-3"
              >
                <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                  {step.number}.
                </span>
                <h3 className="text-base font-semibold text-slate-950">{step.title}</h3>
                <p className="text-sm leading-relaxed text-slate-600">{step.description}</p>
              </div>
            ))}
          </div>

          {/* Three Evidence States */}
          <div className="mt-10 rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-4 space-y-2">
                <h3 className="text-lg font-semibold text-slate-950">
                  Three transparent evidence states
                </h3>
                <p className="text-sm leading-relaxed text-slate-600">
                  No single resume percentage. No prediction of whether you will get hired. Every
                  required skill receives a clear state you can inspect and correct.
                </p>
              </div>
              <div className="lg:col-span-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <EvidenceStateBadge state="SUPPORTED" />
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Your projects, internships, or submitted artifacts clearly show real usage of
                    the skill.
                  </p>
                </div>
                <div className="space-y-2">
                  <EvidenceStateBadge state="CLAIMED_BUT_WEAK" />
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Listed on your resume, but missing concrete project context, implementation
                    detail, or verifiable links.
                  </p>
                </div>
                <div className="space-y-2">
                  <EvidenceStateBadge state="ABSENT" />
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Not demonstrated in the supplied evidence yet—never a claim that you cannot
                    learn it.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Platform Capabilities (Asymmetric Bento) */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-2xl space-y-3">
            <h2 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              Built for real job search workflows, not static demos
            </h2>
            <p className="text-base leading-relaxed text-slate-600">
              Every module in EvidenceLens is engineered around verified external data, user-owned
              evidence records, and actionable execution.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-slate-50/60 p-6 sm:p-8 space-y-4">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-blue-700">
                <Briefcase className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="text-xl font-semibold text-slate-950">
                Live job &amp; company discovery with honest counts
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Filter openings by role, company, location, remote availability, and internship or
                fresher level. Every search surfaces the provider name, retrieval timestamp,
                deduplicated listing count, and direct application link—never fabricated totals or
                scraped mock data.
              </p>
            </div>

            <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-4">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-blue-700">
                <FileCheck2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="text-xl font-semibold text-slate-950">
                Editable Evidence Profile
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Upload a PDF or DOCX resume—or build your profile manually without a resume. Review
                extracted skills, correct misclassifications, and attach GitHub or project links
                directly to each skill.
              </p>
            </div>

            <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-4">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-blue-700">
                <Compass className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="text-xl font-semibold text-slate-950">
                Job-grounded skill roadmaps
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Generate concrete build tasks tied directly to a selected opening&apos;s skill gaps,
                complete with deliverables, acceptance criteria, and evidence reassessment before
                marking mastery.
              </p>
            </div>

            <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-slate-50/60 p-6 sm:p-8 space-y-4">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-blue-700">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="text-xl font-semibold text-slate-950">
                Official documentation, verified videos &amp; application tracking
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Access real official technical documentation and source-attributed learning videos
                explained in the context of your gap, while tracking saved jobs, applications,
                assessments, interviews, and follow-up dates in one workspace.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* For Students & For Colleges */}
      <section className="border-b border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <p className="text-xs font-medium text-blue-700">For Students &amp; Fresh Graduates</p>
                <h2 className="text-2xl font-bold tracking-tight text-slate-950">
                  Know which project to build before you apply
                </h2>
                <ul className="space-y-2.5 text-sm leading-relaxed text-slate-600 list-disc pl-5">
                  <li>See exactly which required skills your resume already proves vs. only lists.</li>
                  <li>Search internships and fresher roles without chasing expired or duplicate listings.</li>
                  <li>Turn missing skills into scoped portfolio projects with clear acceptance criteria.</li>
                  <li>Track every application status and follow-up date alongside your preparation progress.</li>
                </ul>
              </div>
              <div>
                <Link
                  to="/students"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:text-blue-900"
                >
                  Explore student workflows
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <Building2 className="h-4 w-4 text-blue-700" aria-hidden="true" />
                  <span>For Colleges &amp; Placement Cells</span>
                </div>
                <h2 className="text-2xl font-bold tracking-tight text-slate-950">
                  Move campus readiness beyond resume keyword templates
                </h2>
                <ul className="space-y-2.5 text-sm leading-relaxed text-slate-600 list-disc pl-5">
                  <li>Encourage genuine project evidence instead of keyword-stuffed skill lists.</li>
                  <li>Align student mini-projects directly with real industry role requirements.</li>
                  <li>Preserve student privacy with owner-isolated accounts and explicit deletion controls.</li>
                  <li>Keep career guidance honest by avoiding black-box hiring probability scores.</li>
                </ul>
              </div>
              <div>
                <Link
                  to="/colleges"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:text-blue-900"
                >
                  Explore placement-cell benefits
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Privacy & Trust */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5 space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-blue-700">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
                Privacy and data honesty by design
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                Resumes contain sensitive personal history. EvidenceLens minimizes data exposure at
                every layer and gives you direct control over everything stored in your account.
              </p>
              <div className="pt-2">
                <Link
                  to="/privacy"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:text-blue-900"
                >
                  Read our Privacy Policy
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-5 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Lock className="h-4 w-4 text-slate-700" aria-hidden="true" />
                  <span>PII redaction before AI calls</span>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Emails, phone numbers, and personal identifiers are stripped on the server before
                  resume text is sent to Gemini for structured explanation.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 p-5 space-y-2">
                <p className="text-sm font-semibold text-slate-900">Verified owner-only isolation</p>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Database security rules enforce strict per-account access so no user can view
                  another student&apos;s resume, evidence, saved jobs, or applications.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 p-5 space-y-2">
                <p className="text-sm font-semibold text-slate-900">Full deletion controls</p>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Delete individual resumes, evidence records, saved jobs, applications, or your
                  entire account and private records directly from settings.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 p-5 space-y-2">
                <p className="text-sm font-semibold text-slate-900">Zero fabricated metrics</p>
                <p className="text-sm text-slate-600 leading-relaxed">
                  We never invent job counts, company openings, courses, or placement claims. If a
                  connected source is unavailable, we state that plainly.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="bg-slate-950 text-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl space-y-2">
            <h2 className="text-2xl font-bold tracking-tight text-white">
              Start building verifiable evidence for your target role
            </h2>
            <p className="text-sm leading-relaxed text-slate-300">
              Create your account, verify your email, and set up your career goals or resume in a
              few minutes.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <LinkButton
              to="/signup"
              variant="primary"
              size="lg"
              className="bg-white text-slate-950 border-white hover:bg-slate-100 hover:border-slate-100"
            >
              Create Free Account
            </LinkButton>
            <LinkButton
              to="/login"
              variant="ghost"
              size="lg"
              className="text-slate-200 border-slate-700 hover:bg-slate-900 hover:text-white"
            >
              Log in
            </LinkButton>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}

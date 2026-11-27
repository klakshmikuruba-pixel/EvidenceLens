import { ArrowRight } from 'lucide-react';
import { PublicLayout } from '../components/layout/PublicLayout';
import { LinkButton } from '../components/ui/Button';

const STUDENT_USE_CASES = [
  {
    title: 'Second & Third-Year CSE/IT Students',
    summary:
      'Prepare early for technical internships by inspecting what real engineering openings ask for and turning semester projects into verifiable skill evidence.',
  },
  {
    title: 'Final-Year Placement Seekers',
    summary:
      'Identify where your resume lists technologies without concrete project proof, strengthen real descriptions honestly, and focus prep time on high-impact gaps.',
  },
  {
    title: 'Fresh Graduates & Off-Campus Applicants',
    summary:
      'Search connected job sources by role, location, or company, track external applications cleanly, and follow structured build tasks between interview cycles.',
  },
];

export function StudentsPage() {
  return (
    <PublicLayout>
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8 space-y-4">
          <p className="text-sm font-medium text-blue-700">For Students &amp; Fresh Graduates</p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
            Stop guessing which skills matter for real engineering roles
          </h1>
          <p className="text-base leading-relaxed text-slate-600">
            Generic resume checkers tell you to stuff more keywords onto your PDF. EvidenceLens
            helps you verify which skills your work already proves—and gives you a buildable plan
            for the rest.
          </p>
          <div className="pt-2">
            <LinkButton to="/signup" variant="primary" size="lg">
              Start Your Evidence Profile
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </LinkButton>
          </div>
        </div>
      </section>

      <section className="border-b border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8 space-y-6">
          <h2 className="text-2xl font-bold tracking-tight text-slate-950">
            Built for every stage of your campus-to-career transition
          </h2>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {STUDENT_USE_CASES.map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-2.5"
              >
                <h3 className="text-base font-semibold text-slate-950">{item.title}</h3>
                <p className="text-sm leading-relaxed text-slate-600">{item.summary}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white">
        <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8 space-y-6">
          <h2 className="text-2xl font-bold tracking-tight text-slate-950">
            What you can do inside your workspace
          </h2>
          <ul className="space-y-3 text-sm leading-relaxed text-slate-700 list-disc pl-5">
            <li>
              Upload a PDF or DOCX resume—or skip resume upload completely and build your Evidence
              Profile manually from projects and GitHub repositories.
            </li>
            <li>
              Search live, source-attributed internships and entry-level roles by keyword, company,
              location, or remote preference.
            </li>
            <li>
              Compare any job&apos;s skill requirements against your evidence profile and correct
              any extracted item that needs clarification.
            </li>
            <li>
              Follow practical project tasks paired with official documentation and verified
              learning videos, then submit new project links for reassessment.
            </li>
            <li>
              Save roles and track your own application pipeline (Interested, Applied, Assessment,
              Interview, Offer) with follow-up notes.
            </li>
          </ul>
        </div>
      </section>
    </PublicLayout>
  );
}

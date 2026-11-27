import { PublicLayout } from '../components/layout/PublicLayout';

export function TermsPage() {
  return (
    <PublicLayout>
      <article className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8 space-y-10">
        <header className="space-y-3 border-b border-slate-200 pb-8">
          <p className="text-sm font-medium text-blue-700">Terms of Use</p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950">
            EvidenceLens platform terms
          </h1>
          <p className="text-sm text-slate-500">
            Clear expectations for students, graduates, and educational users
          </p>
        </header>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-950">
            1. Scope of evidence evaluation
          </h2>
          <p className="text-sm leading-relaxed text-slate-700">
            EvidenceLens evaluates how well your supplied resume or project artifacts demonstrate
            technical skills requested in job descriptions. It does not calculate an employability
            score, does not predict hiring decisions, and makes no guarantee of interviews or job
            offers.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-950">
            2. Third-party job listings and learning resources
          </h2>
          <p className="text-sm leading-relaxed text-slate-700">
            Job listings displayed in EvidenceLens come from connected external job data providers
            and reflect source availability at the stated retrieval timestamp. Employer hiring
            status, compensation, and application processes are controlled solely by the respective
            employers and job providers.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-950">
            3. Honest representation and account security
          </h2>
          <p className="text-sm leading-relaxed text-slate-700">
            You are responsible for ensuring that all resume entries, project links, and submitted
            evidence accurately represent your own work. You agree not to upload malicious files,
            attempt unauthorized access to other accounts, or abuse platform APIs.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-950">
            4. Account termination and data removal
          </h2>
          <p className="text-sm leading-relaxed text-slate-700">
            You may delete your account and private records at any time from your account settings.
            We may suspend accounts that violate security rules or misuse external provider APIs.
          </p>
        </section>
      </article>
    </PublicLayout>
  );
}

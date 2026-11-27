import { PublicLayout } from '../components/layout/PublicLayout';

export function PrivacyPage() {
  return (
    <PublicLayout>
      <article className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8 space-y-10">
        <header className="space-y-3 border-b border-slate-200 pb-8">
          <p className="text-sm font-medium text-blue-700">Privacy Policy</p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950">
            How EvidenceLens handles your career data
          </h1>
          <p className="text-sm text-slate-500">
            Privacy by design · No sale of personal data · Direct deletion controls
          </p>
        </header>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-950">1. Information you provide</h2>
          <p className="text-sm leading-relaxed text-slate-700">
            When you create an account, EvidenceLens stores your account email, display name,
            verification status, and career preferences (such as target role, preferred locations,
            and experience level). If you choose to upload a resume or submit project evidence, we
            store only the structured evidence records, extracted skills, saved jobs, roadmap
            progress, and application notes needed to run your workspace.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-950">
            2. Resume handling and PII redaction
          </h2>
          <p className="text-sm leading-relaxed text-slate-700">
            Raw resume files are validated for type and size before parsing and are not retained
            indefinitely by default. Before any resume text is sent to our server-side AI service
            (Gemini) for structured gap or evidence explanation, EvidenceLens redacts personal
            identifiers including email addresses, phone numbers, and personal contact headers.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-950">
            3. Access isolation and external links
          </h2>
          <p className="text-sm leading-relaxed text-slate-700">
            Private career records are isolated per authenticated, email-verified account using
            Cloud Firestore Security Rules. EvidenceLens does not scrape private user profiles, does
            not sell or rent student data to third parties, and asks for your action before storing
            optional external project or repository links.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-950">4. Your deletion controls</h2>
          <p className="text-sm leading-relaxed text-slate-700">
            From Account Settings and Privacy &amp; Data Controls, you can individually delete
            resumes, evidence records, saved jobs, or application entries, clear your stored career
            data, or delete your account along with its private Firestore records.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-950">5. Third-party services</h2>
          <p className="text-sm leading-relaxed text-slate-700">
            Job application links and learning resource links direct you to external employer or
            publisher websites governed by their own privacy policies. EvidenceLens does not submit
            job applications on your behalf.
          </p>
        </section>
      </article>
    </PublicLayout>
  );
}

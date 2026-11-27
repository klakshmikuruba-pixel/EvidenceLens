import { PublicLayout } from '../components/layout/PublicLayout';
import { LinkButton } from '../components/ui/Button';

export function NotFoundPage() {
  return (
    <PublicLayout>
      <section className="mx-auto max-w-xl px-4 py-24 text-center space-y-5">
        <p className="font-mono text-sm font-semibold text-blue-700 tabular-nums">404</p>
        <h1 className="text-3xl font-bold tracking-tight text-slate-950">Page not found</h1>
        <p className="text-sm leading-relaxed text-slate-600">
          The page you requested does not exist or may have moved.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <LinkButton to="/" variant="primary">
            Return Home
          </LinkButton>
          <LinkButton to="/how-it-works" variant="secondary">
            How It Works
          </LinkButton>
        </div>
      </section>
    </PublicLayout>
  );
}

import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { Logo } from '../ui/Logo';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
          <Logo to="/" />
          <Link
            to="/"
            className="text-sm font-medium text-slate-600 hover:text-slate-950 whitespace-nowrap shrink-0"
          >
            Back to home
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <div className="w-full max-w-md space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="space-y-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-950">{title}</h1>
              <p className="text-sm leading-relaxed text-slate-600">{subtitle}</p>
            </div>

            <div className="mt-6">{children}</div>
          </div>

          {footer && <div className="text-center text-sm text-slate-600">{footer}</div>}

          <div className="flex items-start gap-2.5 px-2 text-xs leading-relaxed text-slate-500">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <p>
              Private career data is isolated per verified account. Personal identifiers are
              redacted before any optional AI text explanation runs.{' '}
              <Link to="/privacy" className="font-medium text-slate-700 underline hover:text-slate-950">
                Read Privacy Policy
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

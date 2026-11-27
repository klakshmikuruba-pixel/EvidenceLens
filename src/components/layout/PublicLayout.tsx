import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { PUBLIC_NAV_LINKS } from '../../lib/routes';
import { useAuth } from '../../context/AuthContext';
import { Logo } from '../ui/Logo';
import { LinkButton } from '../ui/Button';

interface PublicLayoutProps {
  children: ReactNode;
}

export function PublicLayout({ children }: PublicLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const { user, authReady } = useAuth();
  const isVerifiedSignedIn = authReady && Boolean(user?.emailVerified);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
          <Logo to="/" />

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            {PUBLIC_NAV_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 transition-colors hover:text-slate-950 ${
                    isActive
                      ? 'text-slate-950 underline decoration-blue-700 decoration-2 underline-offset-8'
                      : ''
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-4 shrink-0">
            {isVerifiedSignedIn ? (
              <LinkButton to="/dashboard" variant="primary" size="sm">
                Dashboard
              </LinkButton>
            ) : (
              <>
                <Link
                  to="/login"
                  className="text-sm font-medium text-slate-700 hover:text-slate-950 whitespace-nowrap shrink-0 px-2 py-2"
                >
                  Log in
                </Link>
                <LinkButton to="/signup" variant="primary" size="sm">
                  Get Started
                </LinkButton>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-public-nav"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 md:hidden cursor-pointer"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div
            id="mobile-public-nav"
            className="border-t border-slate-200 bg-white px-4 py-4 md:hidden"
          >
            <nav aria-label="Mobile primary" className="flex flex-col gap-1">
              {PUBLIC_NAV_LINKS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-slate-100 text-slate-950'
                        : 'text-slate-700 hover:bg-slate-50 hover:text-slate-950'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="mt-4 flex flex-col gap-2 border-t border-slate-200 pt-4">
              {isVerifiedSignedIn ? (
                <LinkButton to="/dashboard" variant="primary" fullWidth>
                  Dashboard
                </LinkButton>
              ) : (
                <>
                  <LinkButton to="/login" variant="secondary" fullWidth>
                    Log in
                  </LinkButton>
                  <LinkButton to="/signup" variant="primary" fullWidth>
                    Get Started
                  </LinkButton>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
            <div className="md:col-span-5 space-y-3">
              <Logo to="/" size="sm" />
              <p className="max-w-sm text-sm leading-relaxed text-slate-600">
                An evidence-based career action platform for CSE and IT students, internship
                seekers, and fresh graduates.
              </p>
              <p className="text-xs text-slate-500">
                EvidenceLens evaluates how well your supplied artifacts support skill claims—never
                your potential or hiring probability.
              </p>
            </div>

            <div className="md:col-span-2 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Platform</h3>
              <ul className="space-y-2 text-sm text-slate-600">
                <li>
                  <Link to="/how-it-works" className="hover:text-slate-950">
                    How It Works
                  </Link>
                </li>
                <li>
                  <Link to="/students" className="hover:text-slate-950">
                    For Students
                  </Link>
                </li>
                <li>
                  <Link to="/colleges" className="hover:text-slate-950">
                    For Colleges
                  </Link>
                </li>
              </ul>
            </div>

            <div className="md:col-span-2 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Account</h3>
              <ul className="space-y-2 text-sm text-slate-600">
                <li>
                  <Link to="/signup" className="hover:text-slate-950">
                    Create Account
                  </Link>
                </li>
                <li>
                  <Link to="/login" className="hover:text-slate-950">
                    Log In
                  </Link>
                </li>
                <li>
                  <Link to="/forgot-password" className="hover:text-slate-950">
                    Reset Password
                  </Link>
                </li>
                <li>
                  <Link to="/verify-email" className="hover:text-slate-950">
                    Verify Email
                  </Link>
                </li>
              </ul>
            </div>

            <div className="md:col-span-3 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Trust & Legal</h3>
              <ul className="space-y-2 text-sm text-slate-600">
                <li>
                  <Link to="/privacy" className="hover:text-slate-950">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="hover:text-slate-950">
                    Terms of Use
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-2 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} EvidenceLens. Built for transparent career preparation.</p>
            <p>All job listings and learning resources are attributed to their originating providers.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

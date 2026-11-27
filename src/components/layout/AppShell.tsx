import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  BookOpen,
  Bookmark,
  Briefcase,
  Building2,
  ClipboardList,
  Compass,
  FileCheck2,
  LayoutDashboard,
  Menu,
  Settings,
  Shield,
  User,
  X,
} from 'lucide-react';
import { AUTHENTICATED_NAV_LINKS, resolveBreadcrumb, type NavLinkItem } from '../../lib/routes';
import { Logo } from '../ui/Logo';

interface AppShellProps {
  children: ReactNode;
  userDisplayName?: string;
  userEmail?: string;
  onSignOut?: () => void;
}

const ICON_MAP: Record<NonNullable<NavLinkItem['iconName']>, typeof LayoutDashboard> = {
  LayoutDashboard,
  Briefcase,
  Building2,
  FileCheck2,
  Compass,
  BookOpen,
  Bookmark,
  ClipboardList,
  User,
};

export function AppShell({ children, userDisplayName, userEmail, onSignOut }: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const breadcrumb = resolveBreadcrumb(location.pathname);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  const navContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <Logo to="/dashboard" size="sm" />
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close workspace navigation"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Workspace navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {AUTHENTICATED_NAV_LINKS.map((item) => {
          const Icon = item.iconName ? ICON_MAP[item.iconName] : LayoutDashboard;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-3 space-y-1">
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              isActive
                ? 'bg-slate-100 text-slate-950'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
            }`
          }
        >
          <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Account Settings</span>
        </NavLink>
        <NavLink
          to="/settings/privacy"
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              isActive
                ? 'bg-slate-100 text-slate-950'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
            }`
          }
        >
          <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Privacy & Data</span>
        </NavLink>

        {(userDisplayName || userEmail) && (
          <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            {userDisplayName && (
              <p className="truncate text-sm font-medium text-slate-900">{userDisplayName}</p>
            )}
            {userEmail && <p className="truncate text-xs text-slate-500">{userEmail}</p>}
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="mt-2 text-xs font-medium text-slate-700 underline hover:text-slate-950 cursor-pointer"
              >
                Sign out
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 bg-white">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <button
            type="button"
            aria-label="Dismiss navigation backdrop"
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 bg-slate-900/40"
          />
          <aside className="relative z-50 w-72 max-w-[85vw] bg-white border-r border-slate-200">
            {navContent}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open workspace navigation"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 truncate">
              <span className="hidden sm:inline">{breadcrumb.section}</span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 truncate">{breadcrumb.title}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/resume-upload"
              className="text-sm font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
            >
              Upload Resume
            </Link>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-6xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}

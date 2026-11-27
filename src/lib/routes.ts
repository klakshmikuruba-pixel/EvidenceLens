export interface NavLinkItem {
  label: string;
  to: string;
  iconName?:
    | 'LayoutDashboard'
    | 'Briefcase'
    | 'Building2'
    | 'FileCheck2'
    | 'Compass'
    | 'BookOpen'
    | 'Bookmark'
    | 'ClipboardList'
    | 'User';
}

export interface RouteMeta {
  path: string;
  title: string;
  access: 'public' | 'auth' | 'protected';
  section: string;
}

export const PUBLIC_NAV_LINKS: readonly NavLinkItem[] = [
  { label: 'How It Works', to: '/how-it-works' },
  { label: 'For Students', to: '/students' },
  { label: 'For Colleges', to: '/colleges' },
  { label: 'Privacy', to: '/privacy' },
];

export const AUTHENTICATED_NAV_LINKS: readonly NavLinkItem[] = [
  { label: 'Dashboard', to: '/dashboard', iconName: 'LayoutDashboard' },
  { label: 'Find Jobs', to: '/jobs', iconName: 'Briefcase' },
  { label: 'Companies', to: '/companies', iconName: 'Building2' },
  { label: 'Evidence Profile', to: '/evidence-profile', iconName: 'FileCheck2' },
  { label: 'Career Roadmap', to: '/roadmap', iconName: 'Compass' },
  { label: 'Learning Resources', to: '/learning', iconName: 'BookOpen' },
  { label: 'Saved Jobs', to: '/saved-jobs', iconName: 'Bookmark' },
  { label: 'Applications', to: '/applications', iconName: 'ClipboardList' },
  { label: 'Profile', to: '/profile', iconName: 'User' },
];

export const APP_ROUTES: readonly RouteMeta[] = [
  // Public pages
  { path: '/', title: 'EvidenceLens', access: 'public', section: 'Public' },
  { path: '/how-it-works', title: 'How It Works', access: 'public', section: 'Public' },
  { path: '/students', title: 'For Students', access: 'public', section: 'Public' },
  { path: '/colleges', title: 'For Colleges', access: 'public', section: 'Public' },
  { path: '/privacy', title: 'Privacy Policy', access: 'public', section: 'Legal' },
  { path: '/terms', title: 'Terms of Use', access: 'public', section: 'Legal' },

  // Authentication pages
  { path: '/login', title: 'Log In', access: 'auth', section: 'Account' },
  { path: '/signup', title: 'Create Account', access: 'auth', section: 'Account' },
  { path: '/forgot-password', title: 'Forgot Password', access: 'auth', section: 'Account' },
  { path: '/reset-password', title: 'Reset Password', access: 'auth', section: 'Account' },
  { path: '/verify-email', title: 'Verify Email', access: 'auth', section: 'Account' },

  // Authenticated pages (protected — wired to Firebase Auth in Phase 2)
  { path: '/onboarding', title: 'Career Setup', access: 'protected', section: 'Workspace' },
  { path: '/resume-upload', title: 'Resume Upload', access: 'protected', section: 'Workspace' },
  { path: '/evidence-profile', title: 'Evidence Profile', access: 'protected', section: 'Workspace' },
  { path: '/dashboard', title: 'Career Dashboard', access: 'protected', section: 'Workspace' },
  { path: '/jobs', title: 'Job Discovery', access: 'protected', section: 'Opportunities' },
  { path: '/jobs/:jobId', title: 'Job Details', access: 'protected', section: 'Opportunities' },
  { path: '/jobs/:jobId/gaps', title: 'Job Skill Gap', access: 'protected', section: 'Opportunities' },
  { path: '/companies', title: 'Companies', access: 'protected', section: 'Opportunities' },
  { path: '/companies/:companyId', title: 'Company Details', access: 'protected', section: 'Opportunities' },
  { path: '/companies/:companyId/jobs', title: 'Company Jobs', access: 'protected', section: 'Opportunities' },
  { path: '/roadmap', title: 'Career Roadmap', access: 'protected', section: 'Growth' },
  { path: '/roadmap/:taskId', title: 'Task Details', access: 'protected', section: 'Growth' },
  { path: '/evidence-submit', title: 'Evidence Submission', access: 'protected', section: 'Growth' },
  { path: '/learning', title: 'Learning Resources', access: 'protected', section: 'Growth' },
  { path: '/saved-jobs', title: 'Saved Jobs', access: 'protected', section: 'Tracking' },
  { path: '/applications', title: 'Application Tracker', access: 'protected', section: 'Tracking' },
  { path: '/applications/:applicationId', title: 'Application Details', access: 'protected', section: 'Tracking' },
  { path: '/profile', title: 'Profile', access: 'protected', section: 'Account' },
  { path: '/settings', title: 'Account Settings', access: 'protected', section: 'Account' },
  { path: '/settings/privacy', title: 'Privacy and Data Controls', access: 'protected', section: 'Account' },
];

export function isProtectedPath(pathname: string): boolean {
  const clean = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  const exact = APP_ROUTES.find((r) => r.path === clean);
  if (exact) {
    return exact.access === 'protected';
  }
  const protectedPrefixes = [
    '/onboarding',
    '/resume-upload',
    '/evidence-profile',
    '/evidence-submit',
    '/dashboard',
    '/jobs/',
    '/companies/',
    '/roadmap/',
    '/learning',
    '/saved-jobs',
    '/applications/',
    '/profile',
    '/settings',
  ];
  return protectedPrefixes.some((prefix) => clean.startsWith(prefix));
}

export function resolveBreadcrumb(pathname: string): { section: string; title: string } {
  const clean = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  const exact = APP_ROUTES.find((r) => r.path === clean);
  if (exact) {
    return { section: exact.section, title: exact.title };
  }
  if (/^\/jobs\/[^/]+\/gaps$/.test(clean)) {
    return { section: 'Opportunities', title: 'Job Skill Gap' };
  }
  if (/^\/jobs\/[^/]+$/.test(clean)) {
    return { section: 'Opportunities', title: 'Job Details' };
  }
  if (/^\/companies\/[^/]+\/jobs$/.test(clean)) {
    return { section: 'Opportunities', title: 'Company Jobs' };
  }
  if (/^\/companies\/[^/]+$/.test(clean)) {
    return { section: 'Opportunities', title: 'Company Details' };
  }
  if (/^\/roadmap\/[^/]+$/.test(clean)) {
    return { section: 'Growth', title: 'Task Details' };
  }
  if (/^\/applications\/[^/]+$/.test(clean)) {
    return { section: 'Tracking', title: 'Application Details' };
  }
  return { section: 'EvidenceLens', title: 'Page' };
}

import type { ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { evaluateProtectedAccess } from '../lib/authPolicy';
import { sanitizeNextPath } from '../lib/validation';
import { AppShell } from '../components/layout/AppShell';

interface ProtectedRouteGateProps {
  children: ReactNode;
}

export function ProtectedRouteGate({ children }: ProtectedRouteGateProps) {
  const { user, authReady, profile, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const decision = evaluateProtectedAccess(
    authReady,
    user
      ? {
          uid: user.uid,
          email: user.email,
          emailVerified: user.emailVerified,
        }
      : null
  );

  if (decision === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-700"
        >
          <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
          <span>Checking your session...</span>
        </div>
      </div>
    );
  }

  if (decision === 'redirect_login') {
    const safeNext = sanitizeNextPath(`${location.pathname}${location.search}`);
    return <Navigate to={`/login?reason=auth_required&next=${encodeURIComponent(safeNext)}`} replace />;
  }

  if (decision === 'redirect_verify') {
    const emailParam = user?.email ? `&email=${encodeURIComponent(user.email)}` : '';
    return <Navigate to={`/verify-email?status=pending${emailParam}`} replace />;
  }

  async function handleSignOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <AppShell
      userDisplayName={profile?.displayName || user?.displayName || undefined}
      userEmail={profile?.email || user?.email || undefined}
      onSignOut={() => void handleSignOut()}
    >
      {children}
    </AppShell>
  );
}

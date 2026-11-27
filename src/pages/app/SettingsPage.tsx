import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { FIREBASE_PROJECT_ID } from '../../lib/firebase';
import { mapFirebaseAuthError } from '../../lib/authPolicy';
import { Button, LinkButton } from '../../components/ui/Button';
import { NoticeBanner } from '../../components/ui/NoticeBanner';

export function SettingsPage() {
  const navigate = useNavigate();
  const { user, profile, requestPasswordReset, logout } = useAuth();
  const [resetBusy, setResetBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ variant: 'success' | 'error'; message: string } | null>(
    null
  );

  const providers = user?.providerData.map((p) => p.providerId).filter(Boolean) ?? [];
  const hasPasswordProvider = providers.includes('password');

  async function handleSendPasswordReset() {
    if (!user?.email) return;
    setFeedback(null);
    setResetBusy(true);
    try {
      await requestPasswordReset(user.email);
      setFeedback({
        variant: 'success',
        message: `Password reset email sent to ${user.email} via Firebase Authentication.`,
      });
    } catch (err) {
      setFeedback({
        variant: 'error',
        message: mapFirebaseAuthError(err, FIREBASE_PROJECT_ID),
      });
    } finally {
      setResetBusy(false);
    }
  }

  async function handleSignOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="max-w-2xl space-y-6">
      <header className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">Account Settings</h1>
        <p className="text-sm text-slate-600">
          Manage your Firebase authentication session, password reset access, and privacy controls.
        </p>
      </header>

      {feedback && (
        <NoticeBanner variant={feedback.variant}>{feedback.message}</NoticeBanner>
      )}

      <section className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-200">
        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900">Verified Identity</h2>
            <p className="text-sm text-slate-600">{profile?.displayName || user?.displayName || 'Unnamed user'}</p>
            <p className="text-xs text-slate-500">
              {user?.email} · Providers:{' '}
              <span className="font-mono">{providers.join(', ') || 'firebase'}</span>
            </p>
          </div>
          <LinkButton to="/profile" variant="secondary" size="sm">
            Edit Profile
          </LinkButton>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-md">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <KeyRound className="h-4 w-4 text-slate-600" aria-hidden="true" />
              <span>Password Reset</span>
            </div>
            <p className="text-sm text-slate-600">
              {hasPasswordProvider
                ? 'Send a Firebase password reset link directly to your verified email address.'
                : 'You signed in with an external provider (such as Google). You can still request a password reset email if password sign-in is enabled.'}
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={resetBusy || !user?.email}
            onClick={() => void handleSendPasswordReset()}
          >
            {resetBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Send Reset Email
          </Button>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-md">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-slate-600" aria-hidden="true" />
              <span>Privacy &amp; Data Controls</span>
            </div>
            <p className="text-sm text-slate-600">
              Review all records stored under your UID, manage resume and AI defaults, clear
              workspace data, or permanently delete your account. Review our{' '}
              <Link to="/privacy" className="font-medium text-blue-700 underline">
                Privacy Policy
              </Link>
              .
            </p>
          </div>
          <LinkButton to="/settings/privacy" variant="secondary" size="sm">
            Open Privacy Controls
          </LinkButton>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900">Sign Out</h2>
            <p className="text-sm text-slate-600">End your current session on this browser.</p>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={() => void handleSignOut()}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign Out
          </Button>
        </div>
      </section>
    </div>
  );
}

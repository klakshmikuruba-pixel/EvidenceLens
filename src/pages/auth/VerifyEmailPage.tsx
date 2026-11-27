import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, LogOut, MailCheck, RefreshCw } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button, LinkButton } from '../../components/ui/Button';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { useAuth } from '../../context/AuthContext';
import { FIREBASE_PROJECT_ID } from '../../lib/firebase';
import { extractFirebaseErrorCode, mapFirebaseAuthError } from '../../lib/authPolicy';

type VerificationState = 'pending' | 'sent' | 'verified' | 'expired';

function parseStatus(raw: string | null): VerificationState {
  if (raw === 'sent' || raw === 'verified' || raw === 'expired') {
    return raw;
  }
  return 'pending';
}

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, authReady, resendVerificationEmail, refreshCurrentUser, applyVerificationCode, logout } =
    useAuth();

  const oobCode = searchParams.get('oobCode');
  const mode = searchParams.get('mode');
  const emailParam = searchParams.get('email') || user?.email || '';

  const [status, setStatus] = useState<VerificationState>(() =>
    user?.emailVerified ? 'verified' : parseStatus(searchParams.get('status'))
  );
  const [feedback, setFeedback] = useState<{ variant: 'info' | 'success' | 'error'; message: string } | null>(
    null
  );
  const [busy, setBusy] = useState(false);

  // Sync status when Firebase auth state loads or updates
  useEffect(() => {
    if (authReady && user?.emailVerified) {
      setStatus('verified');
    }
  }, [authReady, user?.emailVerified]);

  // Apply Firebase email verification link automatically if opened with ?mode=verifyEmail&oobCode=...
  useEffect(() => {
    if (!oobCode || (mode && mode !== 'verifyEmail')) {
      return;
    }

    let cancelled = false;
    setBusy(true);
    setFeedback(null);

    void (async () => {
      try {
        await applyVerificationCode(oobCode);
        if (cancelled) return;
        setStatus('verified');
        setFeedback({
          variant: 'success',
          message: 'Your email address has been verified with Firebase Authentication.',
        });
      } catch (err) {
        if (cancelled) return;
        const code = extractFirebaseErrorCode(err);
        if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
          setStatus('expired');
        }
        setFeedback({
          variant: 'error',
          message: mapFirebaseAuthError(err, FIREBASE_PROJECT_ID),
        });
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [oobCode, mode, applyVerificationCode]);

  async function handleCheckStatus() {
    setFeedback(null);
    if (!user) {
      setFeedback({
        variant: 'info',
        message: 'Log in first so we can check your account verification status.',
      });
      return;
    }

    setBusy(true);
    try {
      const isNowVerified = await refreshCurrentUser();
      if (isNowVerified) {
        setStatus('verified');
        setFeedback({
          variant: 'success',
          message: 'Email verified. Redirecting to Career Setup...',
        });
        navigate('/onboarding', { replace: true });
      } else {
        setStatus('pending');
        setFeedback({
          variant: 'info',
          message:
            'Your email is still marked unverified. Open the link in your inbox, then check again.',
        });
      }
    } catch (err) {
      setFeedback({
        variant: 'error',
        message: mapFirebaseAuthError(err, FIREBASE_PROJECT_ID),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleResendRequest() {
    setFeedback(null);
    if (!user) {
      setFeedback({
        variant: 'info',
        message: 'Sign in with your email and password first to resend the verification email.',
      });
      return;
    }

    setBusy(true);
    try {
      await resendVerificationEmail();
      setStatus('sent');
      setFeedback({
        variant: 'success',
        message: `A new verification email was sent to ${user.email}.`,
      });
    } catch (err) {
      setFeedback({
        variant: 'error',
        message: mapFirebaseAuthError(err, FIREBASE_PROJECT_ID),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <AuthLayout
      title="Verify your email address"
      subtitle="Unverified accounts cannot access protected career features, resume uploads, or saved job tracking."
      footer={
        <>
          Need to use a different address?{' '}
          <Link to="/signup" className="font-medium text-blue-700 hover:text-blue-900 underline">
            Return to Sign Up
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
          {status === 'verified' ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-700 shrink-0" aria-hidden="true" />
          ) : (
            <MailCheck className="mt-0.5 h-5 w-5 text-blue-700 shrink-0" aria-hidden="true" />
          )}
          <div className="space-y-1 text-sm">
            <p className="font-medium text-slate-900">
              {status === 'verified'
                ? 'Email verified'
                : status === 'expired'
                  ? 'Verification link expired'
                  : status === 'sent'
                    ? 'Verification email sent'
                    : 'Verification pending'}
            </p>
            <p className="text-slate-600 leading-relaxed">
              {status === 'verified'
                ? 'Your email address is verified. You now have access to Career Setup and your private workspace.'
                : status === 'expired'
                  ? 'This verification link is invalid or expired. Sign in and request a fresh verification email below.'
                  : emailParam
                    ? `We sent a verification link to ${emailParam}. Open that link, then click "I've verified my email" below.`
                    : 'Open the verification link sent to your inbox by Firebase Authentication, then continue.'}
            </p>
          </div>
        </div>

        {feedback && (
          <NoticeBanner variant={feedback.variant}>{feedback.message}</NoticeBanner>
        )}

        <div className="space-y-2.5">
          {status === 'verified' ? (
            user ? (
              <LinkButton to="/onboarding" variant="primary" size="lg" fullWidth>
                Continue to Career Setup
              </LinkButton>
            ) : (
              <LinkButton to="/login" variant="primary" size="lg" fullWidth>
                Log in to Continue
              </LinkButton>
            )
          ) : (
            <>
              <Button
                type="button"
                variant="primary"
                size="lg"
                fullWidth
                disabled={busy}
                onClick={() => void handleCheckStatus()}
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                )}
                I&apos;ve verified my email
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                fullWidth
                disabled={busy}
                onClick={() => void handleResendRequest()}
              >
                Resend verification email
              </Button>
              {user && (
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  fullWidth
                  disabled={busy}
                  onClick={() => void handleSignOut()}
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign out ({user.email})
                </Button>
              )}
            </>
          )}
        </div>

        <div className="border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-500 space-y-1">
          <p className="font-medium text-slate-700">Verification status</p>
          <p>
            Verification emails are delivered directly by Firebase Authentication. Check your spam
            or institutional mail quarantine if you do not see it within a few minutes.
          </p>
        </div>
      </div>
    </AuthLayout>
  );
}

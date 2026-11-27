import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { useAuth } from '../../context/AuthContext';
import { FIREBASE_PROJECT_ID } from '../../lib/firebase';
import { mapFirebaseAuthError } from '../../lib/authPolicy';
import { normalizeEmail, sanitizeNextPath, validateLoginInput } from '../../lib/validation';

export function LoginPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, authReady, signInWithEmail, signInWithGoogle } = useAuth();

  const redirectReason = searchParams.get('reason');
  const rawNext = searchParams.get('next');
  const nextPath = sanitizeNextPath(rawNext, '/dashboard');
  const resetDone = searchParams.get('reset') === 'success';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  useEffect(() => {
    if (!authReady || !user) return;
    if (user.emailVerified) {
      navigate(nextPath, { replace: true });
    } else {
      const emailParam = user.email ? `&email=${encodeURIComponent(user.email)}` : '';
      navigate(`/verify-email?status=pending${emailParam}`, { replace: true });
    }
  }, [authReady, user, navigate, nextPath]);

  function clearFieldError(field: string) {
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const result = validateLoginInput({ email, password });
    if (!result.valid) {
      setErrors(result.errors);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const signedInUser = await signInWithEmail(normalizeEmail(email), password);
      if (!signedInUser.emailVerified) {
        const emailParam = signedInUser.email
          ? `&email=${encodeURIComponent(signedInUser.email)}`
          : '';
        navigate(`/verify-email?status=pending${emailParam}`, { replace: true });
      } else {
        navigate(nextPath, { replace: true });
      }
    } catch (err) {
      setSubmitError(mapFirebaseAuthError(err, FIREBASE_PROJECT_ID));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleLogin() {
    setSubmitError(null);
    setGoogleSubmitting(true);
    try {
      const signedInUser = await signInWithGoogle();
      if (signedInUser.emailVerified) {
        navigate(nextPath, { replace: true });
      } else {
        navigate('/verify-email?status=pending', { replace: true });
      }
    } catch (err) {
      setSubmitError(mapFirebaseAuthError(err, FIREBASE_PROJECT_ID));
    } finally {
      setGoogleSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Log in to EvidenceLens"
      subtitle="Access your evidence profile, saved jobs, career roadmap, and application tracker."
      footer={
        <>
          New to EvidenceLens?{' '}
          <Link to="/signup" className="font-medium text-blue-700 hover:text-blue-900 underline">
            Create an account
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        {resetDone && (
          <NoticeBanner variant="success" title="Password updated">
            Your password has been updated. Log in with your new password below.
          </NoticeBanner>
        )}

        {redirectReason === 'auth_required' && rawNext && (
          <NoticeBanner variant="info" title="Sign in required">
            Sign in with a verified account to access{' '}
            <span className="font-mono text-xs">{nextPath}</span>.
          </NoticeBanner>
        )}

        {submitError && (
          <NoticeBanner variant="error" title="Sign-in failed">
            {submitError}
          </NoticeBanner>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
          <FormField
            id="login-email"
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="you@college.edu.in"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              clearFieldError('email');
            }}
            error={errors.email}
            disabled={submitting || googleSubmitting}
            required
          />

          <div className="space-y-1.5">
            <FormField
              id="login-password"
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              allowPasswordToggle
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                clearFieldError('password');
              }}
              error={errors.password}
              disabled={submitting || googleSubmitting}
              required
            />
            <div className="flex justify-end">
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-blue-700 hover:text-blue-900"
              >
                Forgot password?
              </Link>
            </div>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={submitting || googleSubmitting}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {submitting ? 'Signing in...' : 'Log In'}
          </Button>
        </form>

        <div className="relative py-1">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-slate-200" />
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="bg-white px-2.5 text-slate-500">or continue with</span>
          </div>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="lg"
          fullWidth
          disabled={submitting || googleSubmitting}
          onClick={() => void handleGoogleLogin()}
        >
          {googleSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {googleSubmitting ? 'Connecting to Google...' : 'Continue with Google'}
        </Button>
      </div>
    </AuthLayout>
  );
}

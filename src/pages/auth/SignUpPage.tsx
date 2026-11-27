import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Circle, Loader2 } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { useAuth } from '../../context/AuthContext';
import { FIREBASE_PROJECT_ID } from '../../lib/firebase';
import { mapFirebaseAuthError } from '../../lib/authPolicy';
import { evaluatePassword, normalizeEmail, validateSignUpInput } from '../../lib/validation';

export function SignUpPage() {
  const navigate = useNavigate();
  const { signUpWithEmail, signInWithGoogle } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  const passwordChecks = evaluatePassword(password);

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

    const result = validateSignUpInput({
      displayName,
      email,
      password,
      confirmPassword,
      acceptedTerms,
    });

    if (!result.valid) {
      setErrors(result.errors);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const normalized = normalizeEmail(email);
      await signUpWithEmail(displayName.trim(), normalized, password);
      navigate(`/verify-email?status=sent&email=${encodeURIComponent(normalized)}`, {
        replace: true,
      });
    } catch (err) {
      setSubmitError(mapFirebaseAuthError(err, FIREBASE_PROJECT_ID));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignUp() {
    setSubmitError(null);
    setGoogleSubmitting(true);
    try {
      const signedInUser = await signInWithGoogle();
      if (signedInUser.emailVerified) {
        navigate('/onboarding', { replace: true });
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
      title="Create your EvidenceLens account"
      subtitle="Start building an evidence-based career profile. Email verification is required before accessing protected career tools."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-blue-700 hover:text-blue-900 underline">
            Log in
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        {submitError && (
          <NoticeBanner variant="error" title="Could not create account">
            {submitError}
          </NoticeBanner>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
          <FormField
            id="signup-name"
            label="Full name"
            type="text"
            autoComplete="name"
            placeholder="e.g., Ananya Sharma"
            value={displayName}
            onChange={(e) => {
              setDisplayName(e.target.value);
              clearFieldError('displayName');
            }}
            error={errors.displayName}
            disabled={submitting || googleSubmitting}
            required
          />

          <FormField
            id="signup-email"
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

          <div className="space-y-2">
            <FormField
              id="signup-password"
              label="Password"
              type="password"
              autoComplete="new-password"
              placeholder="Create a strong password"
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

            <ul
              aria-label="Password requirements"
              className="grid grid-cols-2 gap-1.5 text-xs text-slate-600 pt-0.5"
            >
              {[
                { ok: passwordChecks.minLength, label: '8+ characters' },
                { ok: passwordChecks.hasUppercase, label: 'One uppercase letter' },
                { ok: passwordChecks.hasLowercase, label: 'One lowercase letter' },
                { ok: passwordChecks.hasNumber, label: 'One number' },
              ].map((item) => (
                <li
                  key={item.label}
                  className={`flex items-center gap-1.5 ${
                    item.ok ? 'text-emerald-700 font-medium' : 'text-slate-500'
                  }`}
                >
                  {item.ok ? (
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Circle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  )}
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>
          </div>

          <FormField
            id="signup-confirm-password"
            label="Confirm password"
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter your password"
            allowPasswordToggle
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              clearFieldError('confirmPassword');
            }}
            error={errors.confirmPassword}
            disabled={submitting || googleSubmitting}
            required
          />

          <div className="space-y-1.5 pt-1">
            <label className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-700 cursor-pointer">
              <input
                id="signup-terms"
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => {
                  setAcceptedTerms(e.target.checked);
                  clearFieldError('acceptedTerms');
                }}
                aria-invalid={Boolean(errors.acceptedTerms)}
                disabled={submitting || googleSubmitting}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              <span>
                I agree to the{' '}
                <Link to="/terms" className="font-medium text-blue-700 underline">
                  Terms of Use
                </Link>{' '}
                and{' '}
                <Link to="/privacy" className="font-medium text-blue-700 underline">
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
            {errors.acceptedTerms && (
              <p role="alert" className="text-xs text-red-700">
                {errors.acceptedTerms}
              </p>
            )}
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={submitting || googleSubmitting}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {submitting ? 'Creating account...' : 'Create Account'}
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
          onClick={() => void handleGoogleSignUp()}
        >
          {googleSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {googleSubmitting ? 'Connecting to Google...' : 'Continue with Google'}
        </Button>

        <div className="pt-1 text-center">
          <Link
            to="/verify-email"
            className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
          >
            Already signed up? Check email verification status
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}

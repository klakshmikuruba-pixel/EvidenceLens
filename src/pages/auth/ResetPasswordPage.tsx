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
import { validateResetPasswordInput } from '../../lib/validation';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { verifyResetCode, confirmNewPassword } = useAuth();
  const oobCode = searchParams.get('oobCode');

  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [checkingCode, setCheckingCode] = useState(Boolean(oobCode));
  const [codeError, setCodeError] = useState<string | null>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!oobCode) {
      setCheckingCode(false);
      return;
    }

    let cancelled = false;
    setCheckingCode(true);
    setCodeError(null);

    void (async () => {
      try {
        const accountEmail = await verifyResetCode(oobCode);
        if (!cancelled) setVerifiedEmail(accountEmail);
      } catch (err) {
        if (!cancelled) {
          setCodeError(mapFirebaseAuthError(err, FIREBASE_PROJECT_ID));
        }
      } finally {
        if (!cancelled) setCheckingCode(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [oobCode, verifyResetCode]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    if (!oobCode) {
      setSubmitError('Open this page using a valid password reset link from your email.');
      return;
    }

    const result = validateResetPasswordInput({ password, confirmPassword });
    if (!result.valid) {
      setErrors(result.errors);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      await confirmNewPassword(oobCode, password);
      navigate('/login?reset=success', { replace: true });
    } catch (err) {
      setSubmitError(mapFirebaseAuthError(err, FIREBASE_PROJECT_ID));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="Set a strong password with at least 8 characters, uppercase, lowercase, and a number."
      footer={
        <>
          Return to{' '}
          <Link to="/login" className="font-medium text-blue-700 hover:text-blue-900 underline">
            Log in
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        {!oobCode && (
          <NoticeBanner variant="info" title="Reset link required">
            Open this page from the password reset link sent to your email address. You can request
            a link from the{' '}
            <Link to="/forgot-password" className="font-medium underline">
              Forgot Password
            </Link>{' '}
            page.
          </NoticeBanner>
        )}

        {checkingCode && (
          <NoticeBanner variant="info" title="Verifying reset link">
            Checking your Firebase password reset link...
          </NoticeBanner>
        )}

        {codeError && (
          <NoticeBanner variant="error" title="Invalid or expired reset link">
            {codeError}{' '}
            <Link to="/forgot-password" className="font-medium underline">
              Request a new reset email
            </Link>
            .
          </NoticeBanner>
        )}

        {verifiedEmail && (
          <NoticeBanner variant="info" title="Resetting password">
            Updating password for <span className="font-medium">{verifiedEmail}</span>.
          </NoticeBanner>
        )}

        {submitError && (
          <NoticeBanner variant="error" title="Could not update password">
            {submitError}
          </NoticeBanner>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
          <FormField
            id="reset-password"
            label="New password"
            type="password"
            autoComplete="new-password"
            placeholder="Create a new password"
            allowPasswordToggle
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (errors.password) {
                setErrors((prev) => ({ ...prev, password: '' }));
              }
            }}
            error={errors.password}
            disabled={submitting || checkingCode || Boolean(codeError) || !oobCode}
            required
          />

          <FormField
            id="reset-confirm-password"
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            allowPasswordToggle
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (errors.confirmPassword) {
                setErrors((prev) => ({ ...prev, confirmPassword: '' }));
              }
            }}
            error={errors.confirmPassword}
            disabled={submitting || checkingCode || Boolean(codeError) || !oobCode}
            required
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={submitting || checkingCode || Boolean(codeError) || !oobCode}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {submitting ? 'Updating password...' : 'Update Password'}
          </Button>
        </form>
      </div>
    </AuthLayout>
  );
}

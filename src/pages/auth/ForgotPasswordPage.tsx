import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { useAuth } from '../../context/AuthContext';
import { FIREBASE_PROJECT_ID } from '../../lib/firebase';
import { mapFirebaseAuthError } from '../../lib/authPolicy';
import { normalizeEmail, validateEmail } from '../../lib/validation';

export function ForgotPasswordPage() {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    setSentTo(null);

    const emailError = validateEmail(email);
    if (emailError) {
      setError(emailError);
      return;
    }

    setError(undefined);
    setSubmitting(true);
    try {
      const normalized = normalizeEmail(email);
      await requestPasswordReset(normalized);
      setSentTo(normalized);
    } catch (err) {
      setSubmitError(mapFirebaseAuthError(err, FIREBASE_PROJECT_ID));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter the email address associated with your account to receive a Firebase password reset link."
      footer={
        <>
          Remembered your password?{' '}
          <Link to="/login" className="font-medium text-blue-700 hover:text-blue-900 underline">
            Back to Log in
          </Link>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
        {sentTo && (
          <NoticeBanner variant="success" title="Password reset email sent">
            If an account exists for <span className="font-medium">{sentTo}</span>, Firebase
            Authentication has sent a password reset email. Check your inbox and spam folder.
          </NoticeBanner>
        )}

        {submitError && (
          <NoticeBanner variant="error" title="Could not send reset email">
            {submitError}
          </NoticeBanner>
        )}

        <FormField
          id="forgot-email"
          label="Account email address"
          type="email"
          autoComplete="email"
          placeholder="you@college.edu.in"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (error) setError(undefined);
          }}
          error={error}
          disabled={submitting}
          required
        />

        <Button type="submit" variant="primary" size="lg" fullWidth disabled={submitting}>
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {submitting ? 'Sending reset link...' : 'Send Password Reset Link'}
        </Button>
      </form>
    </AuthLayout>
  );
}

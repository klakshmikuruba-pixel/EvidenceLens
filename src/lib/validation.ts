export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export interface PasswordChecks {
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
  allPassed: boolean;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateEmail(raw: string): string | null {
  const email = normalizeEmail(raw);
  if (!email) {
    return 'Enter your email address.';
  }
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return 'Enter a valid email address (for example, name@college.edu).';
  }
  return null;
}

export function evaluatePassword(password: string): PasswordChecks {
  const minLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  return {
    minLength,
    hasUppercase,
    hasLowercase,
    hasNumber,
    allPassed: minLength && hasUppercase && hasLowercase && hasNumber,
  };
}

export function validateSignUpInput(input: {
  displayName: string;
  email: string;
  password: string;
  confirmPassword: string;
  acceptedTerms: boolean;
}): ValidationResult {
  const errors: Record<string, string> = {};
  const trimmedName = input.displayName.trim();

  if (!trimmedName) {
    errors.displayName = 'Enter your full name.';
  } else if (trimmedName.length < 2) {
    errors.displayName = 'Name must be at least 2 characters.';
  } else if (trimmedName.length > 80) {
    errors.displayName = 'Name must be 80 characters or fewer.';
  }

  const emailError = validateEmail(input.email);
  if (emailError) {
    errors.email = emailError;
  }

  const checks = evaluatePassword(input.password);
  if (!input.password) {
    errors.password = 'Create a password.';
  } else if (!checks.allPassed) {
    errors.password =
      'Password must be at least 8 characters and include uppercase, lowercase, and a number.';
  }

  if (!input.confirmPassword) {
    errors.confirmPassword = 'Confirm your password.';
  } else if (input.password !== input.confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  if (!input.acceptedTerms) {
    errors.acceptedTerms = 'You must agree to the Terms and Privacy Policy to continue.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateLoginInput(input: {
  email: string;
  password: string;
}): ValidationResult {
  const errors: Record<string, string> = {};
  const emailError = validateEmail(input.email);
  if (emailError) {
    errors.email = emailError;
  }
  if (!input.password) {
    errors.password = 'Enter your password.';
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateResetPasswordInput(input: {
  password: string;
  confirmPassword: string;
}): ValidationResult {
  const errors: Record<string, string> = {};
  const checks = evaluatePassword(input.password);
  if (!input.password) {
    errors.password = 'Enter a new password.';
  } else if (!checks.allPassed) {
    errors.password =
      'Password must be at least 8 characters and include uppercase, lowercase, and a number.';
  }
  if (!input.confirmPassword) {
    errors.confirmPassword = 'Confirm your new password.';
  } else if (input.password !== input.confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Ensures post-login redirect targets stay strictly on relative in-app paths,
 * preventing open redirects or javascript:/data: URL injection.
 */
export function sanitizeNextPath(rawPath: string | null | undefined, fallback = '/dashboard'): string {
  if (!rawPath) {
    return fallback;
  }
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('/javascript:') || lower.startsWith('/data:')) {
    return fallback;
  }
  return trimmed;
}

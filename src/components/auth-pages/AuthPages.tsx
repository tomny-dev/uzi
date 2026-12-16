import * as React from "react";
import { cx } from "../../utils/cx";
import styles from "./auth-pages.module.css";

// ── Eye icon (show/hide password) ──
function EyeIcon({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={styles.eyeIcon}>
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" strokeWidth="2" />
        <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={styles.eyeIcon}>
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" stroke="currentColor" strokeWidth="2" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" stroke="currentColor" strokeWidth="2" />
      <line x1="1" y1="1" x2="23" y2="23" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

// ── Internal reusable field ──
interface FieldProps {
  label: string;
  id: string;
  children: React.ReactNode;
  error?: string;
  /** When set, the rendered error carries this id so inputs can reference it. */
  errorId?: string;
}

function Field({ label, id, children, error, errorId }: FieldProps) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      {children}
      {error && <span id={errorId} className={styles.error}>{error}</span>}
    </div>
  );
}

// ── Password input with visibility toggle ──
interface PasswordFieldProps {
  id: string;
  label?: string;
  placeholder?: string;
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  error?: string;
  /** Id the rendered error carries; pairs with the input's aria-describedby. */
  errorId?: string;
  /** aria-describedby target for the field error, when one is shown. */
  describedBy?: string;
  /** Marks the input invalid for assistive technology. */
  invalid?: boolean;
  /** Password-manager hint; reset flows should pass "new-password". */
  autoComplete?: string;
  /** Prevent interaction while the application's reset API is in flight. */
  disabled?: boolean;
  /** Maximum length enforced by the input, matching the app's server policy. */
  maxLength?: number;
}

function PasswordField({ id, label, placeholder, value, onChange, error, errorId, describedBy, invalid, autoComplete, disabled, maxLength }: PasswordFieldProps) {
  const [show, setShow] = React.useState(false);
  const toggleRef = React.useRef<HTMLButtonElement>(null);

  return (
    <Field label={label ?? "Password"} id={id} error={error} errorId={errorId}>
      <div className={styles.passwordWrapper}>
        <input
          id={id}
          type={show ? "text" : "password"}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          className={styles.input}
          autoComplete={autoComplete ?? "current-password"}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          maxLength={maxLength}
        />
        <button
          ref={toggleRef}
          type="button"
          onClick={() => setShow((s) => !s)}
          className={styles.toggle}
          aria-label={show ? "Hide password" : "Show password"}
        >
          <EyeIcon open={show} />
        </button>
      </div>
    </Field>
  );
}

// ── Checkbox row ──
interface CheckboxRowProps {
  label?: string;
  linkText: string;
  linkHref?: string;
}

interface CheckboxRowPropsExtended extends CheckboxRowProps {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
}

function CheckboxRow({ label, linkText, linkHref, checked, onChange }: CheckboxRowPropsExtended) {
  if (!label) return null;
  return (
    <div className={styles.checkboxRow}>
      <label className={styles.checkboxLabel}>
        <input
          type="checkbox"
          className={styles.checkbox}
          checked={checked}
          onChange={(e) => onChange?.(e.target.checked)}
        />
        <span>{label}</span>
      </label>
      {linkHref && (
        <a href={linkHref} className={styles.forgotLink}>
          {linkText}
        </a>
      )}
    </div>
  );
}

// ── Shared props ──
interface BaseAuthPageProps {
  /** Page title */
  title: string;
  /** Page subtitle */
  subtitle?: string;
  /** Footer content (e.g., "No account? Sign up") */
  footer?: React.ReactNode;
  /** Called with form data on valid submit */
  onSubmit?: (data: Record<string, string | boolean>) => void;
  /** Loading state for the submit button */
  loading?: boolean;
  /** Optional brand/logo element */
  brand?: React.ReactNode;
  /** Let the host supply the viewport, background and outer spacing. */
  layout?: "fullscreen" | "embedded";
  /** Extra class for the outer wrapper */
  className?: string;
}

// ── Sign In Page ──
export interface SignInPageProps extends BaseAuthPageProps {
  /** Email placeholder (default "Email address") */
  emailPlaceholder?: string;
  /** Password placeholder (default "Password") */
  passwordPlaceholder?: string;
  /** "Remember me" checkbox label */
  rememberLabel?: string;
  /** "Forgot password" link text */
  forgotLinkText?: string;
  /** "Forgot password" link href */
  forgotLinkHref?: string;
}

export function SignInPage({
  title = "Sign in",
  subtitle,
  footer,
  onSubmit,
  loading = false,
  brand,
  layout = "fullscreen",
  className,
  emailPlaceholder = "Email address",
  passwordPlaceholder = "Password",
  rememberLabel = "Remember me",
  forgotLinkText = "Forgot password?",
  forgotLinkHref,
}: SignInPageProps) {
  const id = React.useId();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [rememberMe, setRememberMe] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [submitted, setSubmitted] = React.useState(false);

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};
    if (!email.trim()) newErrors.email = "Email is required";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) newErrors.email = "Enter a valid email";
    if (!password) newErrors.password = "Password is required";
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!validate()) return;
    onSubmit?.({ email, password, rememberMe });
  };

  const emailId = id + "-email";
  const passwordId = id + "-password";
  const shownEmailError = submitted ? errors.email : undefined;
  const shownPasswordError = submitted ? errors.password : undefined;

  return (
    <div className={cx(styles.authLayout, layout === "embedded" && styles.authLayoutEmbedded, className)}>
      <div className={styles.authCard}>
        {brand && <div className={styles.authBrand}>{brand}</div>}
        <div className={styles.authHeader}>
          <h1 className={styles.authTitle}>{title}</h1>
          {subtitle && <p className={styles.authSubtitle}>{subtitle}</p>}
        </div>
        <form onSubmit={handleSubmit} className={styles.authForm} noValidate>
          <Field label={emailPlaceholder} id={emailId} error={shownEmailError} errorId={emailId + "-error"}>
            <input
              id={emailId}
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={styles.input}
              autoComplete="email"
              autoFocus
              aria-invalid={!!shownEmailError}
              aria-describedby={shownEmailError ? emailId + "-error" : undefined}
            />
          </Field>
          <PasswordField
            label={passwordPlaceholder}
            id={passwordId}
            placeholder={passwordPlaceholder}
            value={password}
            onChange={(e) => { setPassword(e.target.value); if (submitted) setSubmitted(false); }}
            error={shownPasswordError}
            errorId={passwordId + "-error"}
            describedBy={shownPasswordError ? passwordId + "-error" : undefined}
            invalid={!!shownPasswordError}
          />
          <CheckboxRow
            label={rememberLabel}
            linkText={forgotLinkText}
            linkHref={forgotLinkHref}
            checked={rememberMe}
            onChange={(c) => { setRememberMe(c); if (submitted) setSubmitted(false); }}
          />
          <button
            type="submit"
            disabled={loading}
            className={styles.submitButton}
          >
            {loading ? (
              <>
                <span className={styles.spinner} />
                Signing in...
              </>
            ) : (
              "Sign in"
            )}
          </button>
        </form>
        {footer && (
          <>
            <hr className={styles.divider} />
            <p className={styles.authFooter}>{footer}</p>
          </>
        )}
      </div>
    </div>
  );
}

// ── Sign Up Page ──
export interface SignUpPageProps extends BaseAuthPageProps {
  /** Email placeholder */
  emailPlaceholder?: string;
  /** Password placeholder */
  passwordPlaceholder?: string;
  /** Confirm password placeholder */
  confirmPasswordPlaceholder?: string;
  /** Checkbox label (e.g., "I agree to the Terms of Service") */
  checkboxLabel?: string;
  /** Checkbox href */
  checkboxLinkText?: string;
  /** Checkbox href */
  checkboxLinkHref?: string;
}

export function SignUpPage({
  title = "Create an account",
  subtitle,
  footer,
  onSubmit,
  loading = false,
  brand,
  layout = "fullscreen",
  className,
  emailPlaceholder = "Email address",
  passwordPlaceholder = "Password",
  confirmPasswordPlaceholder = "Confirm password",
  checkboxLabel,
  checkboxLinkText,
  checkboxLinkHref,
}: SignUpPageProps) {
  const id = React.useId();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [agreed, setAgreed] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [submitted, setSubmitted] = React.useState(false);

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};
    if (!email.trim()) newErrors.email = "Email is required";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) newErrors.email = "Enter a valid email";
    if (!password) newErrors.password = "Password is required";
    else if (password.length < 8) newErrors.password = "At least 8 characters";
    if (password !== confirmPassword) newErrors.confirmPassword = "Passwords do not match";
    if (checkboxLabel && !agreed) newErrors.agreed = "You must agree to continue";
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!validate()) return;
    onSubmit?.({ email, password, agreed });
  };

  const emailId = id + "-email";
  const passwordId = id + "-password";
  const confirmId = id + "-confirm";
  const shownEmailError = submitted ? errors.email : undefined;
  const shownPasswordError = submitted ? errors.password : undefined;
  const shownConfirmError = submitted ? errors.confirmPassword : undefined;

  return (
    <div className={cx(styles.authLayout, layout === "embedded" && styles.authLayoutEmbedded, className)}>
      <div className={styles.authCard}>
        {brand && <div className={styles.authBrand}>{brand}</div>}
        <div className={styles.authHeader}>
          <h1 className={styles.authTitle}>{title}</h1>
          {subtitle && <p className={styles.authSubtitle}>{subtitle}</p>}
        </div>
        <form onSubmit={handleSubmit} className={styles.authForm} noValidate>
          <Field label={emailPlaceholder} id={emailId} error={shownEmailError} errorId={emailId + "-error"}>
            <input
              id={emailId}
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => { setEmail(e.target.value); if (submitted) setSubmitted(false); }}
              className={styles.input}
              autoComplete="email"
              autoFocus
              aria-invalid={!!shownEmailError}
              aria-describedby={shownEmailError ? emailId + "-error" : undefined}
            />
          </Field>
          <PasswordField
            label={passwordPlaceholder}
            id={passwordId}
            placeholder={passwordPlaceholder}
            value={password}
            onChange={(e) => { setPassword(e.target.value); if (submitted) setSubmitted(false); }}
            error={shownPasswordError}
            errorId={passwordId + "-error"}
            describedBy={shownPasswordError ? passwordId + "-error" : undefined}
            invalid={!!shownPasswordError}
          />
          <PasswordField
            label={confirmPasswordPlaceholder}
            id={confirmId}
            placeholder={confirmPasswordPlaceholder}
            value={confirmPassword}
            onChange={(e) => { setConfirmPassword(e.target.value); if (submitted) setSubmitted(false); }}
            error={shownConfirmError}
            errorId={confirmId + "-error"}
            describedBy={shownConfirmError ? confirmId + "-error" : undefined}
            invalid={!!shownConfirmError}
          />
          {checkboxLabel && (
            <div className={styles.checkboxRow}>
              <label className={styles.checkboxLabel}>
                <input
                  id={id + "-agreed"}
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => { setAgreed(e.target.checked); if (submitted) setSubmitted(false); }}
                  className={styles.checkbox}
                />
                <span>
                  {checkboxLinkText ? (
                    <>
                      I agree to the{" "}
                      <a href={checkboxLinkHref} className={styles.checkboxLink}>
                        {checkboxLinkText}
                      </a>
                    </>
                  ) : (
                    checkboxLabel
                  )}
                </span>
              </label>
            </div>
          )}
          {submitted && errors.agreed && <span className={styles.error}>{errors.agreed}</span>}
          <button
            type="submit"
            disabled={loading}
            className={styles.submitButton}
          >
            {loading ? (
              <>
                <span className={styles.spinner} />
                Creating account...
              </>
            ) : (
              "Create account"
            )}
          </button>
        </form>
        {footer && (
          <>
            <hr className={styles.divider} />
            <p className={styles.authFooter}>{footer}</p>
          </>
        )}
      </div>
    </div>
  );
}

// ── Forgot Password Page ──
export interface ForgotPasswordPageProps extends BaseAuthPageProps {
  /** Resolves after the app-owned recovery request completes. */
  onSubmit?: (data: Record<string, string | boolean>) => unknown;
  /** Receives request failures; user-facing errors remain generic. */
  onError?: (error: unknown) => void;
  /** Email placeholder */
  emailPlaceholder?: string;
  /** Button text */
  buttonText?: string;
  /** Back to sign in link text */
  backLinkText?: string;
  /** Back to sign in link href */
  backLinkHref?: string;
}

export function ForgotPasswordPage({
  title = "Reset password",
  subtitle = "Enter your email and we'll send a reset link",
  footer,
  onSubmit,
  onError,
  loading = false,
  brand,
  layout = "fullscreen",
  className,
  emailPlaceholder = "Email address",
  buttonText = "Send reset link",
  backLinkText = "Back to sign in",
  backLinkHref = "/signin",
}: ForgotPasswordPageProps) {
  const id = React.useId();
  const [email, setEmail] = React.useState("");
  const [error, setError] = React.useState("");
  const [sent, setSent] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [requestError, setRequestError] = React.useState("");
  const busy = React.useRef(false);
  const disabled = loading || pending || !onSubmit;
  const emailId = id + "-email";
  const errorId = emailId + "-error";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy.current || loading || !onSubmit || sent) return;
    const value = email.trim();
    setRequestError("");
    if (!value) { setError("Email is required"); return; }
    if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) { setError("Enter a valid email"); return; }
    setError("");
    busy.current = true;
    setPending(true);
    try {
      await onSubmit({ email: value });
      setEmail(value);
      setSent(true);
    } catch (failure) {
      setRequestError("Unable to complete the request. Try again.");
      onError?.(failure);
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  return (
    <div className={cx(styles.authLayout, layout === "embedded" && styles.authLayoutEmbedded, className)}>
      <div className={styles.authCard}>
        {brand && <div className={styles.authBrand}>{brand}</div>}
        <div className={styles.authHeader}>
          <h1 className={styles.authTitle}>{title}</h1>
          {subtitle && <p className={styles.authSubtitle}>{subtitle}</p>}
        </div>
        {sent ? (
          <div className={styles.sentMessage} role="status">
            <p className={styles.sentText}>
              If an account exists for <strong>{email}</strong>, you'll receive a reset link shortly.
            </p>
            <a href={backLinkHref} className={styles.backLink}>
              {backLinkText}
            </a>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className={styles.authForm} noValidate aria-busy={loading || pending}>
            <Field label={emailPlaceholder} id={emailId} error={error} errorId={errorId}>
              <input
                id={emailId}
                name="email"
                type="email"
                maxLength={254}
                required
                disabled={disabled}
                aria-invalid={!!error}
                aria-describedby={error ? errorId : undefined}
                placeholder="you@example.com"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setError(""); setRequestError(""); }}
                className={styles.input}
                autoComplete="email"
                autoFocus
              />
            </Field>
            {requestError && <p role="alert" className={styles.error}>{requestError}</p>}
            <button
              type="submit"
              disabled={disabled}
              className={styles.submitButton}
            >
              {loading || pending ? (
                <>
                  <span className={styles.spinner} />
                  Sending...
                </>
              ) : (
                buttonText
              )}
            </button>
          </form>
        )}
        {footer && (
          <>
            <hr className={styles.divider} />
            <p className={styles.authFooter}>{footer}</p>
          </>
        )}
      </div>
    </div>
  );
}

// ── Reset Password Page (recovery completion) ──
export interface ResetPasswordPageProps extends Omit<BaseAuthPageProps, "onSubmit"> {
  /** The recovery token the application reads from its own URL and passes in. */
  token?: string;
  /** Neutral message shown when the recovery link is missing or expired. */
  invalidTokenMessage?: string;
  /** New password placeholder */
  passwordPlaceholder?: string;
  /** Confirm password placeholder */
  confirmPasswordPlaceholder?: string;
  /** Button text */
  buttonText?: string;
  /** Minimum new-password length; defaults to 8. */
  minPasswordLength?: number;
  /** Maximum new-password length the application's server policy allows. */
  passwordMaxLength?: number;
  /** App-supplied safe user-facing error (for example a rejected reset). */
  error?: string;
  /** Back to sign in link text */
  backLinkText?: string;
  /** Back to sign in link href */
  backLinkHref?: string;
  /** Prevent interaction until the application's reset API is ready. */
  disabled?: boolean;
  /** Called when the application-supplied submit rejects; the raw error stays app-side. */
  onError?: (error: unknown) => void;
  /** Called with the recovery token and new password on a valid submit; resolve only after server confirmation. Without a handler, submission is disabled. */
  onSubmit?: (data: { token: string; password: string }) => unknown;
}

export function ResetPasswordPage({
  title = "Set a new password",
  subtitle,
  footer,
  onSubmit,
  loading = false,
  brand,
  layout = "fullscreen",
  className,
  token,
  invalidTokenMessage = "This reset link is invalid or has expired. Request a new link to continue.",
  passwordPlaceholder = "New password",
  confirmPasswordPlaceholder = "Confirm new password",
  buttonText = "Reset password",
  minPasswordLength = 8,
  passwordMaxLength,
  error,
  backLinkText,
  backLinkHref,
  disabled = false,
  onError,
}: ResetPasswordPageProps) {
  const id = React.useId();
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState(false);
  const [completed, setCompleted] = React.useState(false);
  const [requestError, setRequestError] = React.useState("");
  const busy = React.useRef(false);

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {};
    if (!password) nextErrors.password = "Password is required";
    else if (password.length < minPasswordLength) {
      nextErrors.password = `Password must be at least ${minPasswordLength} characters`;
    } else if (passwordMaxLength !== undefined && password.length > passwordMaxLength) {
      nextErrors.password = `Password must be at most ${passwordMaxLength} characters`;
    }
    if (password !== confirmPassword) nextErrors.confirmPassword = "Passwords do not match";
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token || !onSubmit || loading || busy.current || disabled || completed || pending) return;
    if (!validate()) return;
    busy.current = true;
    setPending(true);
    setRequestError("");
    try {
      await onSubmit({ token, password });
      setPassword("");
      setConfirmPassword("");
      setCompleted(true);
    } catch (failure) {
      // Never surface the raw failure; the app receives it through onError.
      setRequestError("Unable to reset your password. Try again or request a new link.");
      onError?.(failure);
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  const backLink = backLinkText ? (
    <a href={backLinkHref} className={styles.backLink}>
      {backLinkText}
    </a>
  ) : null;
  const shownError = requestError || error;
  const busyButton = loading || pending;
  const formDisabled = disabled || busyButton || !onSubmit;
  const clearLocalErrors = () => {
    setErrors({});
    setRequestError("");
  };
  const passwordId = id + "-password";
  const confirmId = id + "-confirm";

  return (
    <div className={cx(styles.authLayout, layout === "embedded" && styles.authLayoutEmbedded, className)}>
      <div className={styles.authCard}>
        {brand && <div className={styles.authBrand}>{brand}</div>}
        <div className={styles.authHeader}>
          <h1 className={styles.authTitle}>{title}</h1>
          {subtitle && <p className={styles.authSubtitle}>{subtitle}</p>}
        </div>
        {!token ? (
          <div className={styles.sentMessage}>
            <p className={styles.sentText}>{invalidTokenMessage}</p>
            {backLink}
          </div>
        ) : completed ? (
          <>
            <p role="status" className={styles.sentText}>
              Your password has been reset. You can sign in with your new password.
            </p>
            {backLink}
          </>
        ) : (
          <form onSubmit={handleSubmit} className={styles.authForm} noValidate>
            {shownError && (
              <p role="alert" className={styles.error}>
                {shownError}
              </p>
            )}
            <PasswordField
              label="New password"
              id={passwordId}
              placeholder={passwordPlaceholder}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                clearLocalErrors();
              }}
              error={errors.password}
              errorId={passwordId + "-error"}
              describedBy={errors.password ? passwordId + "-error" : undefined}
              invalid={Boolean(errors.password)}
              autoComplete="new-password"
              disabled={formDisabled}
              maxLength={passwordMaxLength}
            />
            <PasswordField
              label="Confirm new password"
              id={confirmId}
              placeholder={confirmPasswordPlaceholder}
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                clearLocalErrors();
              }}
              error={errors.confirmPassword}
              errorId={confirmId + "-error"}
              describedBy={errors.confirmPassword ? confirmId + "-error" : undefined}
              invalid={Boolean(errors.confirmPassword)}
              autoComplete="new-password"
              disabled={formDisabled}
              maxLength={passwordMaxLength}
            />
            <button
              type="submit"
              disabled={formDisabled}
              className={styles.submitButton}
            >
              {busyButton ? (
                <>
                  <span className={styles.spinner} />
                  Resetting...
                </>
              ) : (
                buttonText
              )}
            </button>
            {backLink}
          </form>
        )}
        {footer && (
          <>
            <hr className={styles.divider} />
            <p className={styles.authFooter}>{footer}</p>
          </>
        )}
      </div>
    </div>
  );
}

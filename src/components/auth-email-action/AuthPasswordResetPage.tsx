"use client";

import * as React from "react";
import { AuthCard, type AuthCardProps } from "../auth-card/AuthCard";
import { AuthField, AuthForm } from "../auth-form/AuthForm";
import { Input } from "../input/Input";
import { Button } from "../button/Button";
import styles from "../auth-page/auth-page.module.css";

type LayoutProps = Pick<AuthCardProps, "brand" | "footer" | "layout" | "className">;

export interface AuthPasswordResetPageProps extends LayoutProps {
  /** Resolve only after the app's server has successfully completed the reset. */
  onSubmit: (password: string) => Promise<void> | void;
  /** Match the app's server-side password policy. */
  minPasswordLength?: number;
  passwordMaxLength?: number;
  /** Disable while the application checks whether a reset can be attempted. */
  disabled?: boolean;
  onError?: (error: unknown) => void;
}

/** Reset completion UI only. The app owns the reset token, session and server validation. */
export function AuthPasswordResetPage({
  onSubmit, minPasswordLength = 8, passwordMaxLength, disabled = false, onError, ...layout
}: AuthPasswordResetPageProps) {
  const [password, setPassword] = React.useState("");
  const [confirmation, setConfirmation] = React.useState("");
  const [errors, setErrors] = React.useState<{ password?: string; confirmation?: string }>({});
  const [requestError, setRequestError] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [completed, setCompleted] = React.useState(false);
  const busy = React.useRef(false);
  const id = React.useId();
  const passwordId = id + "-password";
  const confirmationId = id + "-confirmation";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || disabled || completed) return;
    const next: typeof errors = {};
    if (!password) next.password = "Password is required";
    else if (password.length < minPasswordLength) next.password = "Use at least " + minPasswordLength + " characters";
    else if (passwordMaxLength !== undefined && password.length > passwordMaxLength) next.password = "Password is too long";
    if (!confirmation) next.confirmation = "Confirm your password";
    else if (password !== confirmation) next.confirmation = "Passwords do not match";
    setErrors(next);
    setRequestError("");
    if (Object.keys(next).length) return;

    busy.current = true;
    setPending(true);
    try {
      await onSubmit(password);
      setPassword("");
      setConfirmation("");
      setCompleted(true);
    } catch (failure) {
      setRequestError("Unable to reset your password. Try again or request a new link.");
      onError?.(failure);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <AuthCard {...layout} title="Choose a new password">
      {completed ? <p role="status">Your password has been reset. You can sign in with your new password.</p> :
        <AuthForm onSubmit={submit} noValidate aria-busy={pending}>
          <AuthField htmlFor={passwordId} label="New password" error={errors.password}>
            <Input id={passwordId} name="password" type="password" autoComplete="new-password"
              required minLength={minPasswordLength} maxLength={passwordMaxLength} value={password}
              disabled={disabled || pending} aria-invalid={!!errors.password}
              aria-describedby={errors.password ? passwordId + "-error" : undefined}
              onChange={event => { setPassword(event.target.value); setErrors({}); setRequestError(""); }} />
          </AuthField>
          <AuthField htmlFor={confirmationId} label="Confirm password" error={errors.confirmation}>
            <Input id={confirmationId} name="confirmPassword" type="password" autoComplete="new-password"
              required maxLength={passwordMaxLength} value={confirmation}
              disabled={disabled || pending} aria-invalid={!!errors.confirmation}
              aria-describedby={errors.confirmation ? confirmationId + "-error" : undefined}
              onChange={event => { setConfirmation(event.target.value); setErrors(old => ({ ...old, confirmation: undefined })); setRequestError(""); }} />
          </AuthField>
          {requestError && <p role="alert" className={styles.error}>{requestError}</p>}
          <Button type="submit" size="lg" disabled={disabled || pending}>{pending ? "Resetting..." : "Reset password"}</Button>
        </AuthForm>}
    </AuthCard>
  );
}

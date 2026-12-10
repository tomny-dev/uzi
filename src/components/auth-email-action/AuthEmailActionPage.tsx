import * as React from "react";
import { AuthCard, type AuthCardProps } from "../auth-card/AuthCard";
import { AuthField, AuthForm } from "../auth-form/AuthForm";
import { Input } from "../input/Input";
import { Button } from "../button/Button";
import styles from "../auth-page/auth-page.module.css";

type LayoutProps = Pick<AuthCardProps, "brand" | "footer" | "layout" | "className">;
export interface AuthEmailActionPageProps extends LayoutProps {
  mode: "recovery" | "verification";
  onSubmit: (email: string) => Promise<unknown> | unknown;
  initialEmail?: string;
  disabled?: boolean;
  onError?: (error: unknown) => void;
}

/** Recovery/resend UI only. A completed callback must not reveal account existence. */
export function AuthEmailActionPage({ mode, onSubmit, initialEmail = "", disabled, onError, ...layout }: AuthEmailActionPageProps) {
  const [email, setEmail] = React.useState(initialEmail);
  const [pending, setPending] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const [fieldError, setFieldError] = React.useState("");
  const [requestError, setRequestError] = React.useState("");
  const busy = React.useRef(false);
  const id = React.useId();
  const recovery = mode === "recovery";
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || disabled || sent) return;
    const value = email.trim();
    if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setRequestError("");
      setFieldError("Enter a valid email address");
      return;
    }
    busy.current = true;
    setPending(true);
    setFieldError("");
    setRequestError("");
    try {
      await onSubmit(value);
      setSent(true);
    } catch (failure) {
      setRequestError("Unable to complete the request. Try again.");
      onError?.(failure);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <AuthCard {...layout} title={recovery ? "Reset password" : "Verify your email"}>
      {sent ? <p role="status">If this email is eligible, you will receive a link shortly.</p> :
        <AuthForm onSubmit={submit} noValidate aria-busy={pending}>
          <AuthField htmlFor={id} label="Email" error={fieldError}>
            <Input id={id} name="email" type="email" autoComplete="email" maxLength={254}
              required value={email} disabled={disabled || pending}
              aria-invalid={!!fieldError} aria-describedby={fieldError ? id + "-error" : undefined}
              onChange={event => { setEmail(event.target.value); setFieldError(""); setRequestError(""); }} />
          </AuthField>
          {requestError && <p role="alert" className={styles.error}>{requestError}</p>}
          <Button type="submit" disabled={disabled || pending}>{pending ? "Sending..." : recovery ? "Send reset link" : "Send verification link"}</Button>
        </AuthForm>}
    </AuthCard>
  );
}

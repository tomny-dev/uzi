"use client";

import * as React from "react";
import { Alert } from "../alert/Alert";
import { Button } from "../button/Button";
import { Pill } from "../pill/Pill";
import { cx } from "../../utils/cx";
import styles from "./auth-sessions.module.css";

/** One session row as reported by your authentication provider. */
export interface AuthSessionSummary {
  id: string;
  /** When the session was created (ISO string or Date). */
  createdAt: string | Date;
  /** When the session expires (ISO string or Date). */
  expiresAt: string | Date;
  /** Friendly device label supplied by the application (for example parsed from userAgent). */
  deviceLabel?: string;
  /** Raw user agent reported by the authentication provider. */
  userAgent?: string | null;
  ipAddress?: string | null;
  /** Marks the session that belongs to the current request. */
  current?: boolean;
}

export interface AuthSessionsPanelProps {
  sessions: readonly AuthSessionSummary[];
  /** App-owned revocation; the row shows a pending state while it runs. */
  onRevoke?: (sessionId: string) => Promise<unknown> | unknown;
  /** App-owned action that revokes every session except the current one. */
  onRevokeOthers?: () => Promise<unknown> | unknown;
  title?: string;
  description?: string;
  emptyMessage?: string;
  revokeLabel?: string;
  revokeOthersLabel?: string;
  /** Prevent interaction until the application's session API is ready. */
  disabled?: boolean;
  /** Called when an app-owned callback rejects; the panel shows a generic failure. */
  onError?: (error: unknown, sessionId: string) => void;
  className?: string;
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value;
}

const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/**
 * Deterministic, locale-independent rendering with an explicit UTC timezone
 * label so consumers never have to guess which zone a bare timestamp uses;
 * <time> keeps the machine-readable value. Unparsable values pass through
 * unchanged.
 */
function formatSessionDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const month = MONTH_LABELS[date.getUTCMonth()];
  const day = date.getUTCDate();
  const year = date.getUTCFullYear();
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${month} ${day}, ${year} ${hours}:${minutes} UTC`;
}

/**
 * Account session UI: lists active sessions with a revoke action per row.
 * The application owns session data, revocation calls and redirects; Uzi owns
 * only the accessible presentation and pending/error states.
 */
export function AuthSessionsPanel({
  sessions,
  onRevoke,
  onRevokeOthers,
  title = "Active sessions",
  description,
  emptyMessage = "No active sessions.",
  revokeLabel = "Revoke",
  revokeOthersLabel = "Sign out other sessions",
  disabled = false,
  onError,
  className,
}: AuthSessionsPanelProps) {
  const [pendingId, setPendingId] = React.useState<string | null>(null);
  const [pendingOthers, setPendingOthers] = React.useState(false);
  const [requestError, setRequestError] = React.useState("");
  const busy = React.useRef(false);

  const revoke = async (sessionId: string) => {
    if (busy.current || disabled || !onRevoke) return;
    busy.current = true;
    setPendingId(sessionId);
    setRequestError("");
    try {
      await onRevoke(sessionId);
    } catch (failure) {
      setRequestError("Unable to revoke the session. Try again.");
      onError?.(failure, sessionId);
    } finally {
      busy.current = false;
      setPendingId(null);
    }
  };

  const revokeAllOthers = async () => {
    if (busy.current || disabled || !onRevokeOthers) return;
    busy.current = true;
    setPendingOthers(true);
    setRequestError("");
    try {
      await onRevokeOthers();
    } catch (failure) {
      setRequestError("Unable to sign out other sessions. Try again.");
      onError?.(failure, "");
    } finally {
      busy.current = false;
      setPendingOthers(false);
    }
  };

  return (
    <section className={cx(styles.panel, className)} aria-label={title}>
      <h2 className={styles.title}>{title}</h2>
      {description && <p className={styles.description}>{description}</p>}
      {requestError && <Alert tone="error">{requestError}</Alert>}
      {sessions.length === 0 ? (
        <p className={styles.empty}>{emptyMessage}</p>
      ) : (
        <ul className={styles.list}>
          {sessions.map((session) => {
            const created = toIso(session.createdAt);
            const expires = toIso(session.expiresAt);
            const rowPending = pendingId === session.id;
            return (
              <li key={session.id} className={styles.row} aria-busy={rowPending || undefined}>
                <div className={styles.rowMain}>
                  <span className={styles.device}>
                    {session.deviceLabel ?? session.userAgent ?? "Unknown device"}
                  </span>
                  {session.current && (
                    <Pill tone="info" size="sm">
                      Current
                    </Pill>
                  )}
                </div>
                <dl className={styles.meta}>
                  <div>
                    <dt>Signed in</dt>
                    <dd>
                      <time dateTime={created}>{formatSessionDate(created)}</time>
                    </dd>
                  </div>
                  <div>
                    <dt>Expires</dt>
                    <dd>
                      <time dateTime={expires}>{formatSessionDate(expires)}</time>
                    </dd>
                  </div>
                  {session.ipAddress && (
                    <div>
                      <dt>IP address</dt>
                      <dd>{session.ipAddress}</dd>
                    </div>
                  )}
                </dl>
                {onRevoke && (
                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={disabled || pendingOthers || pendingId !== null}
                      onClick={() => void revoke(session.id)}
                    >
                      {rowPending ? "Revoking..." : revokeLabel}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {onRevokeOthers && sessions.length > 1 && (
        <div>
          <Button
            type="button"
            variant="outline"
            disabled={disabled || pendingOthers || pendingId !== null}
            onClick={() => void revokeAllOthers()}
          >
            {pendingOthers ? "Signing out..." : revokeOthersLabel}
          </Button>
        </div>
      )}
    </section>
  );
}
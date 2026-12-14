"use client";

import * as React from "react";
import { Alert } from "../alert/Alert";
import { Button } from "../button/Button";
import { Pill } from "../pill/Pill";
import { cx } from "../../utils/cx";
import { formatSessionTimestamp, hasDeviceLabel, sessionHeading } from "./session-metadata";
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
  if (!(value instanceof Date)) return value;
  return Number.isNaN(value.getTime()) ? "" : value.toISOString();
}

/**
 * Deterministic UTC rendering until mount, then the viewer's own timezone
 * with a short timezone name. The effect-only upgrade keeps the initial
 * render SSR-safe; failures fall back to the deterministic rendering.
 */
function useLocalTimeZoneFormatter(): Intl.DateTimeFormat | null {
  const [formatter, setFormatter] = React.useState<Intl.DateTimeFormat | null>(null);
  React.useEffect(() => {
    try {
      setFormatter(
        new Intl.DateTimeFormat(undefined, {
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZoneName: "short",
        }),
      );
    } catch {
      setFormatter(null);
    }
  }, []);
  return formatter;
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
  const localTimeZone = useLocalTimeZoneFormatter();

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
            // Raw user-agent text stays optional detail for apps that do not
            // supply a device label; the heading is always the concise label.
            const showRawUserAgent = !hasDeviceLabel(session.deviceLabel) && Boolean(session.userAgent);
            return (
              <li key={session.id} className={styles.row} aria-busy={rowPending || undefined}>
                <div className={styles.rowMain}>
                  <span className={styles.device}>
                    {sessionHeading(session.deviceLabel, session.userAgent)}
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
                      <time dateTime={created}>{formatSessionTimestamp(created, localTimeZone)}</time>
                    </dd>
                  </div>
                  <div>
                    <dt>Expires</dt>
                    <dd>
                      <time dateTime={expires}>{formatSessionTimestamp(expires, localTimeZone)}</time>
                    </dd>
                  </div>
                  {session.ipAddress && (
                    <div>
                      <dt>IP address</dt>
                      <dd>{session.ipAddress}</dd>
                    </div>
                  )}
                  {showRawUserAgent && (
                    <div>
                      <dt>User agent</dt>
                      <dd>{session.userAgent}</dd>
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

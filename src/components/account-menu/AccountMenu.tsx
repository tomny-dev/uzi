"use client";

import { useState, type ReactNode } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "../avatar/Avatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "../dropdown-menu/DropdownMenu";
import styles from "./account-menu.module.css";

export interface AccountMenuProps {
  /** Full identity in the menu. The trigger defaults to the local part. */
  identity: string;
  name?: string;
  avatarSrc?: string;
  initials?: string;
  label?: string;
  avatarOnly?: boolean;
  children?: ReactNode;
  signingOut?: boolean;
  /** The application handles session changes, errors and navigation. */
  onSignOut: () => void | Promise<void>;
  onSignOutError?: (error: unknown) => void;
  signOutLabel?: string;
  pendingLabel?: string;
}

export function AccountMenu({
  identity, name, avatarSrc, initials, label, avatarOnly, children,
  signingOut, onSignOut, onSignOutError, signOutLabel = "Sign out", pendingLabel = "Signing out…",
}: AccountMenuProps) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const busy = pending || signingOut === true;
  const display = name?.trim() || identity.split("@")[0] || identity;
  const fallback = display.split(/[\s._-]+/u).filter(Boolean).slice(0, 2)
    .map(part => Array.from(part)[0]).join("").toUpperCase() || "?";

  async function signOut() {
    if (busy) return;
    setFailed(false);
    setPending(true);
    try {
      await Promise.resolve().then(onSignOut);
    } catch (error) {
      if (onSignOutError) onSignOutError(error);
      else { setFailed(true); setOpen(true); }
    } finally {
      setPending(false);
    }
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        className={styles.trigger}
        aria-label={busy ? pendingLabel : label ?? `Account menu for ${identity}`}
        aria-busy={busy}
        disabled={busy}
      >
        <Avatar size="sm" aria-hidden="true">
          {avatarSrc && <AvatarImage src={avatarSrc} alt="" />}
          <AvatarFallback>{initials || fallback}</AvatarFallback>
        </Avatar>
        {!avatarOnly && <span className={styles.name}>{busy ? pendingLabel : display}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} collisionPadding={8} className={styles.menu}>
        <DropdownMenuLabel className={styles.identity}>{identity}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {children}
        {children && <DropdownMenuSeparator />}
        {failed && <span role="alert">Sign out failed. Please retry.</span>}
        <DropdownMenuItem disabled={busy} onSelect={() => void signOut()}>
          {busy ? pendingLabel : signOutLabel}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

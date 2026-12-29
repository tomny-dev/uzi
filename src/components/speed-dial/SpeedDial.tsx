'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import styles from './speed-dial.module.css';

export interface SpeedDialAction {
  readonly id: string;
  readonly label: string;
  readonly icon: ReactNode;
  readonly count?: number;
  readonly onSelect: () => void;
}

export interface SpeedDialProps {
  readonly id?: string;
  readonly label: string;
  readonly closeLabel: string;
  readonly actions: readonly SpeedDialAction[];
  /** Mirror this action's count on the closed launcher. */
  readonly badgeActionId?: string;
  /** Hide during downward scrolling inside this element. */
  readonly scrollTarget?: RefObject<HTMLElement | null>;
  readonly side?: 'left' | 'right';
}

function Badge({ count }: { count?: number }) {
  if (!count || count < 1) return null;
  return <span aria-hidden="true" className={styles.badge}>{count > 99 ? '99+' : count}</span>;
}

export function SpeedDial({ id, label, closeLabel, actions, badgeActionId, scrollTarget, side = 'right' }: SpeedDialProps) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const badge = actions.find(action => action.id === badgeActionId);

  useEffect(() => {
    const target = scrollTarget?.current;
    if (!target || open) return;
    let last = target.scrollTop;
    let timer: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      const top = Math.max(0, target.scrollTop);
      const atEdge = top <= 8 || top + target.clientHeight >= target.scrollHeight - 1;
      if (!atEdge && Math.abs(top - last) < 6) return;
      clearTimeout(timer);
      const hide = !atEdge && top > last;
      setHidden(hide);
      if (hide) timer = setTimeout(() => setHidden(false), 900);
      last = top;
    };
    target.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      target.removeEventListener('scroll', onScroll);
    };
  }, [scrollTarget, open]);

  useEffect(() => {
    if (!open || !('CloseWatcher' in window)) return;
    // Let Android Back dismiss the dial without adding a navigation entry.
    const Watcher = window.CloseWatcher as new () => EventTarget & { destroy(): void };
    const watcher = new Watcher();
    watcher.addEventListener('close', () => setOpen(false));
    return () => watcher.destroy();
  }, [open]);

  return (
    <Dialog.Root open={open} onOpenChange={next => { setHidden(false); setOpen(next); }}>
      <Dialog.Trigger
        type="button"
        id={id}
        className={styles.launcher}
        data-side={side}
        data-hidden={hidden || undefined}
        aria-label={badge?.count ? `${label}, ${badge.label} (${badge.count})` : label}
      >
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
          {[3, 14].flatMap(x => [3, 14].map(y =>
            <rect key={`${x}-${y}`} x={x} y={y} width="7" height="7" rx="1.5" />
          ))}
        </svg>
        <Badge count={badge?.count} />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          className={styles.panel}
          data-side={side}
          aria-describedby={undefined}
          onCloseAutoFocus={event => {
            // An action may already have transferred focus to a new dialog.
            const dialog = document.activeElement?.closest('[role="dialog"]');
            if (dialog && dialog !== event.target) event.preventDefault();
          }}
        >
          <Dialog.Title className={styles.srOnly}>{label}</Dialog.Title>
          {actions.map(({ id: key, icon, label: name, count, onSelect }) => (
            <Dialog.Close
              key={key}
              type="button"
              className={styles.action}
              aria-label={count ? `${name} (${count})` : name}
              onClick={onSelect}
            >
              <span className={styles.label}>{name}</span>
              <span className={styles.icon} aria-hidden="true">{icon}<Badge count={count} /></span>
            </Dialog.Close>
          ))}
          <Dialog.Close type="button" className={styles.close} aria-label={closeLabel}>
            <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 5l14 14M19 5 5 19" />
            </svg>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

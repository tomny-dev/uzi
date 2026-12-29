"use client";

import { useId } from "react";

/** Connect a controlled AIChatDock to a header/FAB button or a SpeedDial action. */
export function useChatLauncher({
  open, onOpenChange, id, panelId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  id?: string;
  panelId?: string;
}) {
  const uid = useId();
  const launcher = id ?? `uzi-launcher-${uid}`;
  const panel = panelId ?? `uzi-panel-${uid}`;
  return {
    dockProps: { showLauncher: false, externalLauncherId: launcher, panelId: panel, open, onOpenChange },
    buttonProps: {
      id: launcher,
      "aria-controls": panel,
      "aria-expanded": open,
      onClick: () => {
        document.getElementById(launcher)?.focus({ preventScroll: true });
        onOpenChange(!open);
      },
    },
    speedDialId: launcher,
    onSelect: () => onOpenChange(true),
  };
}

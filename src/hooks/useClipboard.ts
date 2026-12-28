"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type ClipboardStatus = "idle" | "pending" | "copied" | "failed";

/** Copy from a user gesture. Failure stays visible for manual selection or retry. */
export function useClipboard(value: string, resetAfterMs = 2000) {
  const [status, setStatus] = useState<ClipboardStatus>("idle");
  const attempt = useRef(0);

  useEffect(() => {
    setStatus("idle");
    return () => {
      // A clipboard write cannot be cancelled. Ignore late results.
      attempt.current++;
    };
  }, [value]);

  useEffect(() => {
    if (status !== "copied") return;
    const timer = setTimeout(() => setStatus("idle"), resetAfterMs);
    return () => clearTimeout(timer);
  }, [status, resetAfterMs]);

  const copy = useCallback(async () => {
    const current = ++attempt.current;
    setStatus("pending");
    try {
      await navigator.clipboard.writeText(value);
      if (current === attempt.current) setStatus("copied");
    } catch {
      if (current === attempt.current) setStatus("failed");
    }
  }, [value]);

  return { copy, status };
}

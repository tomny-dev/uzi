"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export type ClipboardStatus = "idle" | "pending" | "copied" | "failed";

/** Copy from a user gesture. Failure stays visible for manual selection or retry. */
export function useClipboard(value: string, resetAfterMs = 2000) {
  const [feedback, setFeedback] = useState<{
    value: string;
    attempt: number;
    status: ClipboardStatus;
  } | null>(null);
  const attempt = useRef(0);

  // Discard feedback before committing a different value, including A → B → A.
  if (feedback && feedback.value !== value) setFeedback(null);

  useLayoutEffect(() => {
    // Suspense can restore state after disconnecting layout effects.
    if (feedback && feedback.attempt !== attempt.current) setFeedback(null);
    return () => {
      // A write can settle after commit but before passive cleanup.
      attempt.current++;
    };
  }, [value]);

  useEffect(() => {
    if (feedback?.status !== "copied") return;
    const timer = setTimeout(() => {
      if (feedback.attempt === attempt.current) setFeedback(null);
    }, resetAfterMs);
    return () => clearTimeout(timer);
  }, [feedback, resetAfterMs]);

  const copy = useCallback(async () => {
    const current = ++attempt.current;
    const update = (status: ClipboardStatus) => {
      if (current === attempt.current) setFeedback({ value, attempt: current, status });
    };
    update("pending");
    try {
      await navigator.clipboard.writeText(value);
      update("copied");
    } catch {
      update("failed");
    }
  }, [value]);

  return { copy, status: feedback?.status ?? "idle" };
}

import { createElement, Suspense, startTransition, useEffect, useLayoutEffect, useState } from "react";
import { act, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useClipboard } from "./useClipboard";

const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  vi.useFakeTimers();
  writeText.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("copies the current value and clears success after the delay", async () => {
  const { result } = renderHook(() => useClipboard("address"));
  expect(result.current.status).toBe("idle");
  await act(result.current.copy);
  expect(writeText).toHaveBeenCalledWith("address");
  expect(result.current.status).toBe("copied");
  act(() => vi.advanceTimersByTime(2000));
  expect(result.current.status).toBe("idle");
});

it("keeps failure available for manual copy, then allows retry", async () => {
  writeText.mockRejectedValueOnce(new Error("denied"));
  const { result, unmount } = renderHook(() => useClipboard("id"));
  await act(result.current.copy);
  act(() => vi.advanceTimersByTime(5000));
  expect(result.current.status).toBe("failed");
  await act(result.current.copy);
  expect(result.current.status).toBe("copied");
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it("handles an unavailable API", async () => {
  vi.stubGlobal("navigator", {});
  const { result } = renderHook(() => useClipboard("id"));
  await act(result.current.copy);
  expect(result.current.status).toBe("failed");
});

it("ignores a late write after a value change", async () => {
  let finish!: () => void;
  writeText.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
  const { result, rerender } = renderHook((value) => useClipboard(value), {
    initialProps: "old",
  });
  act(() => { void result.current.copy(); });
  expect(result.current.status).toBe("pending");
  rerender("new");
  await act(async () => finish());
  expect(result.current.status).toBe("idle");
  await act(result.current.copy);
  expect(writeText).toHaveBeenLastCalledWith("new");
  rerender("other");
  expect(result.current.status).toBe("idle");
});

it("gives each successful copy the full feedback interval", async () => {
  const { result } = renderHook(() => useClipboard("address"));
  await act(result.current.copy);
  act(() => vi.advanceTimersByTime(1900));
  await act(result.current.copy);
  act(() => vi.advanceTimersByTime(1999));
  expect(result.current.status).toBe("copied");
  act(() => vi.advanceTimersByTime(1));
  expect(result.current.status).toBe("idle");
});

it("commits idle immediately on change, even when returning to a previous value", async () => {
  const commits: string[] = [];
  const { result, rerender } = renderHook((value: string) => {
    const clipboard = useClipboard(value);
    useLayoutEffect(() => {
      commits.push(clipboard.status);
    }, [value]);
    return clipboard;
  }, { initialProps: "A" });
  await act(result.current.copy);
  rerender("B");
  rerender("A");
  expect(commits).toEqual(["idle", "idle", "idle"]);
  expect(vi.getTimerCount()).toBe(0);
});

it.each(["resolve", "reject"] as const)(
  "ignores a write that settles (%s) after commit but before passive cleanup",
  async (outcome) => {
    vi.useRealTimers();
    const events: string[] = [];
    let settle!: () => void;
    writeText.mockReturnValueOnce(new Promise<void>((resolve, reject) => {
      settle = outcome === "resolve" ? resolve : () => reject(new Error("denied"));
    }));
    let cleaned!: () => void;
    const cleanup = new Promise<void>((resolve) => { cleaned = resolve; });
    let write!: Promise<void>;
    const { result, unmount } = renderHook(() => {
      const [value, change] = useState("A");
      const clipboard = useClipboard(value);
      useLayoutEffect(() => {
        events.push(value + ":" + clipboard.status);
        if (value === "B") settle();
      });
      useEffect(() => () => {
        events.push("cleanup");
        cleaned();
      }, [value]);
      return { ...clipboard, change };
    });
    act(() => {
      write = result.current.copy().then(() => { events.push("settled"); });
    });
    // act flushes passive effects synchronously. Let React schedule this transition.
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
    try {
      startTransition(() => result.current.change("B"));
      await Promise.all([write, cleanup]);
    } finally {
      vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    }
    expect(events).toEqual(["A:idle", "A:pending", "B:idle", "settled", "cleanup"]);
    await act(result.current.copy);
    expect(writeText).toHaveBeenLastCalledWith("B");
    expect(result.current.status).toBe("copied");
    unmount();
  },
);

it("allows retry when Suspense restores a hidden pending control", async () => {
  let finish!: () => void;
  writeText.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
  const blocked = new Promise<never>(() => {});
  function Control({ hidden }: { hidden: boolean }) {
    const { copy, status } = useClipboard("address");
    if (hidden) throw blocked;
    return createElement("button", { onClick: copy, disabled: status === "pending" }, status);
  }
  const view = (hidden: boolean) =>
    createElement(Suspense, { fallback: "loading" }, createElement(Control, { hidden }));
  const { getByRole, rerender } = render(view(false));
  act(() => getByRole("button").click());
  expect(getByRole("button").textContent).toBe("pending");
  rerender(view(true));
  await act(async () => finish());
  rerender(view(false));
  expect(getByRole("button").textContent).toBe("idle");
  await act(async () => getByRole("button").click());
  expect(getByRole("button").textContent).toBe("copied");
});

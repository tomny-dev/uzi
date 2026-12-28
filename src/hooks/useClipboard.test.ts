import { act, renderHook } from "@testing-library/react";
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

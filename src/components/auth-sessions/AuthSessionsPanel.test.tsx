import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import * as React from "react";
import { AuthSessionsPanel, type AuthSessionSummary } from "./AuthSessionsPanel";

vi.mock("./auth-sessions.module.css", () => ({
  default: {
    panel: "uzi-panel",
    title: "uzi-title",
    description: "uzi-description",
    list: "uzi-list",
    row: "uzi-row",
    rowMain: "uzi-rowMain",
    device: "uzi-device",
    meta: "uzi-meta",
    empty: "uzi-empty",
  },
}));

const sessions: AuthSessionSummary[] = [
  {
    id: "s1",
    createdAt: "2026-12-01T09:30:00.000Z",
    expiresAt: "2026-12-15T09:30:00.000Z",
    deviceLabel: "Chrome on macOS",
    ipAddress: "203.0.113.7",
    current: true,
  },
  {
    id: "s2",
    createdAt: "2026-12-02T14:00:00.000Z",
    expiresAt: "2026-12-16T14:00:00.000Z",
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)",
    ipAddress: "198.51.100.4",
  },
];

describe("AuthSessionsPanel", () => {
  it("renders sessions with deterministic explicit-UTC dates and machine-readable time elements", () => {
    render(<AuthSessionsPanel sessions={sessions} onRevoke={vi.fn()} />);
    expect(screen.getByRole("region", { name: "Active sessions" })).toBeInTheDocument();
    expect(screen.getByText("Chrome on macOS")).toBeInTheDocument();
    expect(screen.getByText("Current")).toBeInTheDocument();
    const times = screen.getAllByRole("time");
    expect(times[0]).toHaveAttribute("datetime", "2026-12-01T09:30:00.000Z");
    expect(times[0]).toHaveTextContent("Dec 1, 2026 09:30 UTC");
    expect(times[1]).toHaveTextContent("Dec 15, 2026 09:30 UTC");
    expect(screen.getByText("203.0.113.7")).toBeInTheDocument();
  });

  it("passes unparsable dates through unchanged", () => {
    render(
      <AuthSessionsPanel
        sessions={[{ id: "s3", createdAt: "not-a-date", expiresAt: "not-a-date" }]}
      />,
    );
    const times = screen.getAllByRole("time");
    expect(times[0]).toHaveTextContent("not-a-date");
    expect(times[1]).toHaveTextContent("not-a-date");
  });

  it("falls back to the user agent and an unknown-device label", () => {
    render(<AuthSessionsPanel sessions={sessions} />);
    expect(
      screen.getByText("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)"),
    ).toBeInTheDocument();
    render(
      <AuthSessionsPanel
        sessions={[{ id: "s3", createdAt: new Date("2026-12-03T00:00:00.000Z"), expiresAt: "2026-12-17T00:00:00.000Z" }]}
      />,
    );
    expect(screen.getByText("Unknown device")).toBeInTheDocument();
  });

  it("shows an empty state without session rows", () => {
    render(<AuthSessionsPanel sessions={[]} emptyMessage="No devices." />);
    expect(screen.getByText("No devices.")).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("calls onRevoke with the session id and shows a pending state", async () => {
    const onRevoke = vi.fn();
    let resolveRevoke: (() => void) | undefined;
    onRevoke.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveRevoke = resolve;
        }),
    );
    const onRevokeOthers = vi.fn();
    render(<AuthSessionsPanel sessions={sessions} onRevoke={onRevoke} onRevokeOthers={onRevokeOthers} />);
    const revokeButtons = screen.getAllByRole("button", { name: "Revoke" });
    fireEvent.click(revokeButtons[1]);
    expect(onRevoke).toHaveBeenCalledWith("s2");
    expect(screen.getByText("Revoking...")).toBeInTheDocument();
    const others = screen.getByRole("button", { name: "Sign out other sessions" });
    for (const button of [...revokeButtons, others]) expect(button).toBeDisabled();
    fireEvent.click(revokeButtons[0]);
    fireEvent.click(others);
    expect(onRevoke).toHaveBeenCalledTimes(1);
    expect(onRevokeOthers).not.toHaveBeenCalled();
    resolveRevoke?.();
    await waitFor(() => {
      expect(screen.queryByText("Revoking...")).not.toBeInTheDocument();
      for (const button of [...revokeButtons, others]) expect(button).toBeEnabled();
    });
  });

  it("shows a generic failure and reports the error when revocation rejects", async () => {
    const onError = vi.fn();
    const onRevoke = vi.fn().mockRejectedValue(new Error("boom"));
    render(<AuthSessionsPanel sessions={sessions} onRevoke={onRevoke} onError={onError} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Revoke" })[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to revoke the session. Try again.",
    );
    expect(onError).toHaveBeenCalledWith(expect.any(Error), "s1");
  });

  it("offers sign-out of other sessions only when there is more than one", async () => {
    let resolveOthers: (() => void) | undefined;
    const onRevokeOthers = vi.fn(() => new Promise<void>((resolve) => { resolveOthers = resolve; }));
    const onRevoke = vi.fn();
    const { rerender } = render(
      <AuthSessionsPanel sessions={[sessions[0]]} onRevoke={vi.fn()} onRevokeOthers={onRevokeOthers} />,
    );
    expect(screen.queryByRole("button", { name: "Sign out other sessions" })).not.toBeInTheDocument();
    rerender(
      <AuthSessionsPanel sessions={sessions} onRevoke={onRevoke} onRevokeOthers={onRevokeOthers} />,
    );
    const others = screen.getByRole("button", { name: "Sign out other sessions" });
    fireEvent.click(others);
    expect(onRevokeOthers).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Signing out..." })).toBeDisabled();
    const revokeButtons = screen.getAllByRole("button", { name: "Revoke" });
    for (const button of revokeButtons) {
      expect(button).toBeDisabled();
      fireEvent.click(button);
    }
    expect(onRevoke).not.toHaveBeenCalled();
    resolveOthers?.();
    await waitFor(() => {
      expect(others).toBeEnabled();
      for (const button of revokeButtons) expect(button).toBeEnabled();
    });
  });

  it("disables interactions when the app is not ready", () => {
    render(
      <AuthSessionsPanel sessions={sessions} onRevoke={vi.fn()} onRevokeOthers={vi.fn()} disabled />,
    );
    for (const button of screen.getAllByRole("button")) {
      expect(button).toBeDisabled();
    }
  });
});
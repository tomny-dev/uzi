import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import * as React from "react";
import { renderToString } from "react-dom/server";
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
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    ipAddress: "198.51.100.4",
  },
];

describe("AuthSessionsPanel", () => {
  it("renders sessions with machine-readable times", () => {
    render(<AuthSessionsPanel sessions={sessions} onRevoke={vi.fn()} />);
    expect(screen.getByRole("region", { name: "Active sessions" })).toBeInTheDocument();
    expect(screen.getByText("Chrome on macOS")).toBeInTheDocument();
    expect(screen.getByText("Current")).toBeInTheDocument();
    const times = screen.getAllByRole("time");
    expect(times[0]).toHaveAttribute("datetime", "2026-12-01T09:30:00.000Z");
    expect(screen.getByText("203.0.113.7")).toBeInTheDocument();
  });

  it("server-renders offset timestamps in UTC and leaves zone-less timestamps unchanged", () => {
    const createdAt = "2026-12-01T00:30:00+05:00";
    const expiresAt = "2026-12-15T09:30:00";
    const html = renderToString(
      <AuthSessionsPanel sessions={[{ id: "offset", createdAt, expiresAt }]} />,
    );
    expect(html).toContain(`<time dateTime="${createdAt}">Nov 30, 2026 19:30 UTC</time>`);
    expect(html).toContain(`<time dateTime="${expiresAt}">${expiresAt}</time>`);
  });

  it("derives a concise heading and keeps the raw user agent as optional detail", () => {
    render(<AuthSessionsPanel sessions={sessions} />);
    // The second row omits deviceLabel: the heading is the derived label and
    // the raw string stays available as secondary detail, never the heading.
    expect(screen.getByText("Safari on iOS")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBeInTheDocument();
  });

  it("shows the unknown-device label without raw metadata rows", () => {
    render(
      <AuthSessionsPanel
        sessions={[{ id: "s3", createdAt: new Date("2026-12-03T00:00:00.000Z"), expiresAt: "2026-12-17T00:00:00.000Z" }]}
      />,
    );
    expect(screen.getByText("Unknown device")).toBeInTheDocument();
    expect(screen.queryByText("User agent")).not.toBeInTheDocument();
  });

  it("omits the raw user agent when the application supplies a device label", () => {
    render(
      <AuthSessionsPanel
        sessions={[{
          id: "labeled",
          createdAt: "2026-12-01T09:30:00.000Z",
          expiresAt: "2026-12-15T09:30:00.000Z",
          deviceLabel: "Edge on Windows",
          userAgent:
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36 Edg/123.0.0.0",
        }]}
      />,
    );
    expect(screen.getByText("Edge on Windows")).toBeInTheDocument();
    expect(screen.queryByText(/Edg\/123/)).not.toBeInTheDocument();
    expect(screen.queryByText("User agent")).not.toBeInTheDocument();
  });

  it("upgrades the display to the local timezone formatter after mount", () => {
    const createdAt = "2026-12-01T09:30:00-05:00";
    const expiresAt = "2026-12-15T09:30:00";
    const spy = vi
      .spyOn(Intl, "DateTimeFormat")
      .mockImplementation(function () {
        return {
          format: (date: Date) => `LOCAL(${date.toISOString()})`,
        } as unknown as Intl.DateTimeFormat;
      });
    try {
      render(<AuthSessionsPanel sessions={[{ id: "local-time", createdAt, expiresAt }]} />);
    } finally {
      spy.mockRestore();
    }
    const times = screen.getAllByRole("time");
    expect(times[0]).toHaveAttribute("datetime", createdAt);
    expect(times[0]).toHaveTextContent("LOCAL(2026-12-01T14:30:00.000Z)");
    expect(times[1]).toHaveAttribute("datetime", expiresAt);
    expect(times[1].textContent).toBe(expiresAt);
  });

  it("keeps deterministic UTC rendering when the local timezone is unavailable", () => {
    const spy = vi
      .spyOn(Intl, "DateTimeFormat")
      .mockImplementation(function () {
        throw new Error("timezone unavailable");
      });
    try {
      render(<AuthSessionsPanel sessions={[sessions[0]]} />);
    } finally {
      spy.mockRestore();
    }
    expect(screen.getByText("Dec 1, 2026 09:30 UTC")).toBeInTheDocument();
  });

  it("renders invalid timestamps as their raw value without crashing", () => {
    render(
      <AuthSessionsPanel
        sessions={[{
          id: "invalid-date",
          createdAt: "not-a-date",
          expiresAt: "",
          deviceLabel: "Synthetic device",
        }]}
      />,
    );
    const times = screen.getAllByRole("time");
    expect(times[0]).toHaveAttribute("datetime", "not-a-date");
    expect(times[0].textContent).toBe("not-a-date");
    expect(times[1].textContent).toBe("");
  });

  it("shows an empty state without session rows", () => {
    render(<AuthSessionsPanel sessions={[]} emptyMessage="No devices." />);
    expect(screen.getByText("No devices.")).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("keeps other sessions and revocation usable when a row has an invalid Date", async () => {
    const onRevoke = vi.fn();
    render(
      <AuthSessionsPanel
        sessions={[
          { ...sessions[0], createdAt: new Date(NaN) },
          { ...sessions[1], createdAt: new Date(sessions[1].createdAt) },
        ]}
        onRevoke={onRevoke}
      />,
    );

    const times = screen.getAllByRole("time");
    expect(times[0]).toBeEmptyDOMElement();
    expect(times[2]).toHaveAttribute("datetime", "2026-12-02T14:00:00.000Z");
    expect(screen.getByText("Safari on iOS")).toBeInTheDocument();
    const revoke = screen.getAllByRole("button", { name: "Revoke" })[1];
    expect(revoke).toBeEnabled();
    fireEvent.click(revoke);
    expect(onRevoke).toHaveBeenCalledWith("s2");
    await waitFor(() => expect(revoke).toBeEnabled());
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

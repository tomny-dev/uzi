import * as React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthEmailActionPage } from "./AuthEmailActionPage";

describe("AuthEmailActionPage", () => {
  it("waits for successful delivery callback before displaying neutral confirmation", async () => {
    let resolve!: () => void;
    const onSubmit = vi.fn(() => new Promise<void>(done => { resolve = done; }));
    render(<AuthEmailActionPage mode="recovery" onSubmit={onSubmit} initialEmail="person@example.com" />);
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(onSubmit).toHaveBeenCalledWith("person@example.com");
    expect(screen.queryByRole("status")).toBeNull();
    expect((screen.getByRole("button", { name: "Sending..." }) as HTMLButtonElement).disabled).toBe(true);
    resolve();
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("If this email is eligible"));
  });
  it("does not claim delivery after a failure", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("internal details"));
    render(<AuthEmailActionPage mode="verification" onSubmit={onSubmit} initialEmail="person@example.com" />);
    fireEvent.click(screen.getByRole("button", { name: "Send verification link" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Unable to complete"));
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText("internal details")).toBeNull();
  });
});

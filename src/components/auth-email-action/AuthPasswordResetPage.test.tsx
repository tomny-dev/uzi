import * as React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthPasswordResetPage } from "./AuthPasswordResetPage";

function fill(password: string, confirmation = password) {
  fireEvent.change(screen.getByLabelText("New password"), { target: { value: password } });
  fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: confirmation } });
}

describe("AuthPasswordResetPage", () => {
  it("associates required and mismatch errors with their fields", () => {
    const onSubmit = vi.fn();
    render(<AuthPasswordResetPage onSubmit={onSubmit} />);
    const password = screen.getByLabelText("New password");
    const confirmation = screen.getByLabelText("Confirm password");
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(password.getAttribute("aria-describedby")).toBe(screen.getByText("Password is required").id);
    expect(confirmation.getAttribute("aria-describedby")).toBe(screen.getByText("Confirm your password").id);
    fill("example-password", "different-password");
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(confirmation.getAttribute("aria-invalid")).toBe("true");
    expect(confirmation.getAttribute("aria-describedby")).toBe(screen.getByText("Passwords do not match").id);
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(confirmation, { target: { value: "example-password" } });
    expect(confirmation.getAttribute("aria-invalid")).toBe("false");
    expect(confirmation.getAttribute("aria-describedby")).toBeNull();
  });

  it("honors application password length policy", () => {
    const onSubmit = vi.fn();
    render(<AuthPasswordResetPage onSubmit={onSubmit} minPasswordLength={12} passwordMaxLength={64} />);
    fill("short");
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(screen.getByText("Use at least 12 characters")).toBeTruthy();
    expect(screen.getByLabelText("New password").getAttribute("maxlength")).toBe("64");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("preserves exact password characters, blocks concurrent submits and waits for success", async () => {
    let resolve!: () => void;
    const onSubmit = vi.fn(() => new Promise<void>(done => { resolve = done; }));
    render(<AuthPasswordResetPage onSubmit={onSubmit} />);
    const value = "  example-password  ";
    fill(value);
    const password = screen.getByLabelText("New password");
    const confirmation = screen.getByLabelText("Confirm password");
    expect(password.getAttribute("autocomplete")).toBe("new-password");
    expect(confirmation.getAttribute("autocomplete")).toBe("new-password");
    const form = password.closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(value);
    expect((screen.getByRole("button", { name: "Resetting..." }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("status")).toBeNull();
    resolve();
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Your password has been reset"));
    expect(screen.queryByLabelText("New password")).toBeNull();
    expect(screen.queryByLabelText("Confirm password")).toBeNull();
  });

  it("sanitizes server failure and allows retry without claiming success", async () => {
    const failure = new Error("private reset detail");
    const onSubmit = vi.fn().mockRejectedValueOnce(failure).mockResolvedValueOnce(undefined);
    const onError = vi.fn();
    render(<AuthPasswordResetPage onSubmit={onSubmit} onError={onError} />);
    fill("example-password");
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Unable to reset"));
    expect(onError).toHaveBeenCalledWith(failure);
    expect(screen.queryByText("private reset detail")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("does not submit when disabled by the application", () => {
    const onSubmit = vi.fn();
    render(<AuthPasswordResetPage onSubmit={onSubmit} disabled />);
    const password = screen.getByLabelText("New password") as HTMLInputElement;
    expect(password.disabled).toBe(true);
    fireEvent.submit(password.closest("form")!);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

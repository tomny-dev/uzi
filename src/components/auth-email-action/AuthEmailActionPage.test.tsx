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
  it("associates invalid email errors with the input and clears them on edit", () => {
    const onSubmit = vi.fn();
    render(<AuthEmailActionPage mode="recovery" onSubmit={onSubmit} />);
    const email = screen.getByLabelText("Email");
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    const error = screen.getByRole("alert");
    expect(error.textContent).toBe("Enter a valid email address");
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(email.getAttribute("aria-describedby")).toBe(error.id);
    expect(error.id).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(email, { target: { value: "person@example.com" } });
    expect(email.getAttribute("aria-invalid")).toBe("false");
    expect(email.getAttribute("aria-describedby")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("does not claim delivery after a failure", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("internal details"));
    render(<AuthEmailActionPage mode="verification" onSubmit={onSubmit} initialEmail="person@example.com" />);
    fireEvent.click(screen.getByRole("button", { name: "Send verification link" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Unable to complete"));
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText("internal details")).toBeNull();
    expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBe("false");
  });
  it("suppresses duplicate verification submits and allows a retry after failure", async () => {
    let reject!: (reason: Error) => void;
    const failure = new Error("private fixture details");
    const onError = vi.fn();
    const onSubmit = vi.fn()
      .mockImplementationOnce(() => new Promise<void>((_resolve, fail) => { reject = fail; }))
      .mockResolvedValueOnce(undefined);
    render(<AuthEmailActionPage mode="verification" initialEmail="person@example.com" onSubmit={onSubmit} onError={onError} />);
    const form = screen.getByRole("button", { name: "Send verification link" }).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(form.getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByRole("status")).toBeNull();
    reject(failure);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Unable to complete"));
    expect(onError).toHaveBeenCalledWith(failure);
    expect(screen.queryByText("private fixture details")).toBeNull();
    fireEvent.submit(form);
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("If this email is eligible"));
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("does not dispatch verification requests when disabled, even on direct form submission", () => {
    const onSubmit = vi.fn();
    render(<AuthEmailActionPage mode="verification" initialEmail="person@example.com" onSubmit={onSubmit} disabled />);
    const button = screen.getByRole("button", { name: "Send verification link" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.submit(button.closest("form")!);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

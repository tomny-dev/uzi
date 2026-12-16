import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import * as React from "react";
import { SignInPage, SignUpPage, ForgotPasswordPage, ResetPasswordPage } from "./AuthPages";

vi.mock("./auth-pages.module.css", () => ({
  default: {
    authLayoutEmbedded: "uzi-authLayoutEmbedded",
    authLayout: "uzi-authLayout",
    authCard: "uzi-authCard",
    authBrand: "uzi-authBrand",
    authHeader: "uzi-authHeader",
    authTitle: "uzi-authTitle",
    authSubtitle: "uzi-authSubtitle",
    authForm: "uzi-authForm",
    field: "uzi-field",
    label: "uzi-label",
    input: "uzi-input",
    error: "uzi-error",
    passwordWrapper: "uzi-passwordWrapper",
    toggle: "uzi-toggle",
    eyeIcon: "uzi-eyeIcon",
    checkboxRow: "uzi-checkboxRow",
    checkboxLabel: "uzi-checkboxLabel",
    checkbox: "uzi-checkbox",
    forgotLink: "uzi-forgotLink",
    submitButton: "uzi-submitButton",
    spinner: "uzi-spinner",
    divider: "uzi-divider",
    authFooter: "uzi-authFooter",
    sentMessage: "uzi-sentMessage",
    sentText: "uzi-sentText",
    backLink: "uzi-backLink",
  },
}));

// ── Helpers ──
const signInFooter = <a href="/signup">Sign up</a>;
const signUpFooter = <a href="/signin">Sign in</a>;
const forgotFooter = <a href="/signin">Sign in</a>;

// Query by full label text as rendered
const getEmailInput = () => screen.getByLabelText("Email address");
const getPasswordInput = () => screen.getByLabelText("Password");
const getPasswordInputs = () => {
  const inputs: HTMLElement[] = [];
  const pw = screen.queryByLabelText("Password");
  if (pw) inputs.push(pw);
  const cpw = screen.queryByLabelText("Confirm password");
  if (cpw) inputs.push(cpw);
  return inputs;
};

const getSubmitButton = () => screen.getByRole("button", { name: /Sign in|Create account|Send reset link|Signing in|Sending|Reset now/i });
const findEyeToggle = () => screen.getByRole("button", { name: /Show|Hide password/i });

describe("SignInPage", () => {
  it("renders title and subtitle", () => {
    render(<SignInPage title="Sign in" subtitle="Welcome back" footer={signInFooter} />);
    expect(screen.getByRole("heading", { level: 1, name: "Sign in" })).toBeTruthy();
    expect(screen.getByText("Welcome back")).toBeTruthy();
  });

  it("renders email and password fields", () => {
    render(<SignInPage title="Sign in" footer={signInFooter} />);
    expect(getEmailInput()).toBeTruthy();
    expect(getPasswordInput()).toBeTruthy();
  });

  it("renders remember me checkbox and forgot password link", () => {
    render(<SignInPage title="Sign in" footer={signInFooter} forgotLinkHref="/forgot" />);
    expect(screen.getByLabelText("Remember me")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Forgot password?" }).getAttribute("href")).toBe("/forgot");
  });

  it("calls onSubmit with correct data on valid submit", () => {
    const handleSubmit = vi.fn();
    render(
      <SignInPage
        title="Sign in"
        footer={signInFooter}
        onSubmit={handleSubmit}
      />,
    );
    fireEvent.change(getEmailInput(), { target: { value: "user@test.com" } });
    fireEvent.change(getPasswordInput(), { target: { value: "password123" } });
    fireEvent.click(getSubmitButton());
    expect(handleSubmit).toHaveBeenCalledWith({ email: "user@test.com", password: "password123", rememberMe: false });
  });

  it("shows validation error for empty email", () => {
    render(<SignInPage title="Sign in" footer={signInFooter} />);
    fireEvent.click(getSubmitButton());
    expect(screen.getByText("Email is required")).toBeTruthy();
  });

  it("shows validation error for invalid email", () => {
    render(<SignInPage title="Sign in" footer={signInFooter} />);
    fireEvent.change(getEmailInput(), { target: { value: "not-an-email" } });
    expect(getEmailInput().closest("form")).toHaveAttribute("novalidate");
    fireEvent.click(getSubmitButton());
    expect(screen.getByText("Enter a valid email")).toBeTruthy();
    expect(screen.getByText("Password is required")).toBeTruthy();
  });

  it("shows validation error for empty password", () => {
    render(<SignInPage title="Sign in" footer={signInFooter} />);
    fireEvent.change(getEmailInput(), { target: { value: "user@test.com" } });
    fireEvent.click(getSubmitButton());
    expect(screen.getByText("Password is required")).toBeTruthy();
  });

  it("associates validation errors with their inputs", () => {
    render(<SignInPage title="Sign in" footer={signInFooter} />);
    fireEvent.click(getSubmitButton());
    const email = getEmailInput();
    const password = getPasswordInput();
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(
      document.getElementById(email.getAttribute("aria-describedby") ?? "")?.textContent,
    ).toBe("Email is required");
    expect(password.getAttribute("aria-invalid")).toBe("true");
    expect(
      document.getElementById(password.getAttribute("aria-describedby") ?? "")?.textContent,
    ).toBe("Password is required");
    fireEvent.change(email, { target: { value: "user@test.com" } });
    fireEvent.change(password, { target: { value: "secret-password" } });
    fireEvent.click(getSubmitButton());
    expect(email.getAttribute("aria-describedby")).toBeNull();
    expect(password.getAttribute("aria-describedby")).toBeNull();
  });

  it("toggles password visibility", () => {
    render(<SignInPage title="Sign in" footer={signInFooter} />);
    const passwordInput = getPasswordInput();
    expect(passwordInput).toHaveAttribute("type", "password");
    fireEvent.click(findEyeToggle());
    expect(passwordInput).toHaveAttribute("type", "text");
    fireEvent.click(findEyeToggle());
    expect(passwordInput).toHaveAttribute("type", "password");
  });

  it("shows loading state", () => {
    render(<SignInPage title="Sign in" footer={signInFooter} loading />);
    const button = getSubmitButton();
    expect(button).toBeDisabled();
    expect(screen.getByText("Signing in...")).toBeTruthy();
  });

  it("shows footer", () => {
    render(<SignInPage title="Sign in" footer={<a href="/signup">No account? Sign up</a>} />);
    expect(screen.getByRole("link", { name: "No account? Sign up" })).toBeTruthy();
  });

  it("renders custom brand", () => {
    render(
      <SignInPage
        title="Sign in"
        brand={<svg data-testid="brand" />}
        footer={signInFooter}
      />,
    );
    expect(screen.getByTestId("brand")).toBeTruthy();
  });

  it("auto-focuses the email field", () => {
    render(<SignInPage title="Sign in" footer={signInFooter} />);
    expect(document.activeElement).toHaveAttribute("type", "email");
  });
});

describe("SignUpPage", () => {
  it("renders title", () => {
    render(<SignUpPage title="Create an account" footer={signUpFooter} />);
    expect(screen.getByRole("heading", { level: 1, name: "Create an account" })).toBeTruthy();
  });

  it("renders email, password, and confirm password fields with distinct labels", () => {
    render(<SignUpPage title="Sign up" footer={signUpFooter} />);
    expect(getEmailInput()).toBeTruthy();
    expect(screen.getByLabelText("Password")).toBeTruthy();
    expect(screen.getByLabelText("Confirm password")).toBeTruthy();
    expect(getPasswordInputs().length).toBe(2);
  });

  it("works without footer", () => {
    render(<SignUpPage title="Sign up" />);
    expect(screen.getByRole("heading", { level: 1, name: "Sign up" })).toBeTruthy();
  });

  it("uses inline email validation on a native submit click", () => {
    const onSubmit = vi.fn();
    render(<SignUpPage title="Sign up" onSubmit={onSubmit} />);
    fireEvent.change(getEmailInput(), { target: { value: "invalid" } });
    expect(getEmailInput().closest("form")).toHaveAttribute("novalidate");
    fireEvent.click(getSubmitButton());
    expect(screen.getByText("Enter a valid email")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows password length validation error", () => {
    render(<SignUpPage title="Sign up" footer={signUpFooter} checkboxLabel="I agree" />);
    fireEvent.change(getEmailInput(), { target: { value: "user@test.com" } });
    fireEvent.change(getPasswordInputs()[0], { target: { value: "short" } });
    fireEvent.change(getPasswordInputs()[1], { target: { value: "short" } });
    fireEvent.click(screen.getByLabelText("I agree"));
    fireEvent.click(getSubmitButton());
    expect(screen.getByText("At least 8 characters")).toBeTruthy();
  });

  it("shows password mismatch error", () => {
    render(<SignUpPage title="Sign up" footer={signUpFooter} checkboxLabel="I agree" />);
    fireEvent.change(getEmailInput(), { target: { value: "user@test.com" } });
    fireEvent.change(getPasswordInputs()[0], { target: { value: "password123" } });
    fireEvent.change(getPasswordInputs()[1], { target: { value: "different" } });
    fireEvent.click(screen.getByLabelText("I agree"));
    fireEvent.click(getSubmitButton());
    expect(screen.getByText("Passwords do not match")).toBeTruthy();
  });

  it("associates validation errors with their inputs", () => {
    render(<SignUpPage title="Sign up" footer={signUpFooter} />);
    fireEvent.change(getEmailInput(), { target: { value: "person@example.com" } });
    fireEvent.change(getPasswordInputs()[0], { target: { value: "short" } });
    fireEvent.click(getSubmitButton());
    const password = getPasswordInputs()[0];
    const confirmPassword = getPasswordInputs()[1];
    expect(password.getAttribute("aria-invalid")).toBe("true");
    expect(
      document.getElementById(password.getAttribute("aria-describedby") ?? "")?.textContent,
    ).toBe("At least 8 characters");
    expect(confirmPassword.getAttribute("aria-invalid")).toBe("true");
    expect(
      document.getElementById(confirmPassword.getAttribute("aria-describedby") ?? "")?.textContent,
    ).toBe("Passwords do not match");
    fireEvent.change(password, { target: { value: "longenoughpassword" } });
    expect(password.getAttribute("aria-describedby")).toBeNull();
    expect(password.getAttribute("aria-invalid")).toBeNull();
  });

  it("shows checkbox agreement error", () => {
    render(<SignUpPage title="Sign up" footer={signUpFooter} checkboxLabel="I agree to the Terms" />);
    fireEvent.click(getSubmitButton());
    expect(screen.getByText("You must agree to continue")).toBeTruthy();
  });

  it("calls onSubmit with correct data on valid submit", () => {
    const handleSubmit = vi.fn();
    render(
      <SignUpPage
        title="Sign up"
        footer={signUpFooter}
        checkboxLabel="I agree"
        onSubmit={handleSubmit}
      />,
    );
    fireEvent.change(getEmailInput(), { target: { value: "user@test.com" } });
    fireEvent.change(getPasswordInputs()[0], { target: { value: "password123456" } });
    fireEvent.change(getPasswordInputs()[1], { target: { value: "password123456" } });
    fireEvent.click(screen.getByLabelText("I agree"));
    fireEvent.click(getSubmitButton());
    expect(handleSubmit).toHaveBeenCalledWith({ email: "user@test.com", password: "password123456", agreed: true });
  });

  it("renders checkbox link when provided", () => {
    render(
      <SignUpPage
        title="Sign up"
        footer={signUpFooter}
        checkboxLabel="I agree to the Terms"
        checkboxLinkText="Terms of Service"
        checkboxLinkHref="/terms"
      />,
    );
    expect(screen.getByRole("link", { name: "Terms of Service" }).getAttribute("href")).toBe("/terms");
  });
});

describe("ForgotPasswordPage", () => {
  it("renders title and subtitle", () => {
    render(<ForgotPasswordPage title="Reset password" footer={forgotFooter} />);
    expect(screen.getByRole("heading", { level: 1, name: "Reset password" })).toBeTruthy();
    expect(screen.getByText(/Enter your email/i)).toBeTruthy();
  });

  it("calls onSubmit on valid email", async () => {
    const handleSubmit = vi.fn();
    render(<ForgotPasswordPage title="Reset password" footer={forgotFooter} onSubmit={handleSubmit} />);
    fireEvent.change(getEmailInput(), { target: { value: "user@test.com" } });
    fireEvent.click(getSubmitButton());
    expect(handleSubmit).toHaveBeenCalledWith({ email: "user@test.com" });
    expect(await screen.findByRole("status")).toBeInTheDocument();
  });

  it("shows success state after submit", async () => {
    render(<ForgotPasswordPage title="Reset password" footer={forgotFooter} onSubmit={() => {}} />);
    fireEvent.change(getEmailInput(), { target: { value: "user@test.com" } });
    fireEvent.click(getSubmitButton());
    await waitFor(() => {
      expect(screen.getByText(/If an account exists/i)).toBeTruthy();
    });
    expect(screen.getByText("user@test.com")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to sign in" }).getAttribute("href")).toBe("/signin");
  });

  it("shows error for empty email", () => {
    render(<ForgotPasswordPage title="Reset password" footer={forgotFooter} onSubmit={() => {}} />);
    fireEvent.click(getSubmitButton());
    expect(screen.getByText("Email is required")).toBeTruthy();
  });

  it("shows error for invalid email", async () => {
    render(<ForgotPasswordPage title="Reset password" footer={forgotFooter} onSubmit={() => {}} />);
    fireEvent.change(getEmailInput(), { target: { value: "invalid" } });
    expect(getEmailInput().closest("form")).toHaveAttribute("novalidate");
    fireEvent.click(getSubmitButton());
    const error = screen.getByText("Enter a valid email");
    expect(getEmailInput()).toHaveAttribute("aria-invalid", "true");
    expect(getEmailInput()).toHaveAttribute("aria-describedby", error.id);
  });

  it("shows loading state", () => {
    render(<ForgotPasswordPage title="Reset password" footer={forgotFooter} loading />);
    const button = getSubmitButton();
    expect(button).toBeDisabled();
    expect(screen.getByText("Sending...")).toBeTruthy();
  });

  it("renders custom back link in success state", async () => {
    render(<ForgotPasswordPage title="Reset password" footer={forgotFooter} onSubmit={() => {}} backLinkText="← Back to login" backLinkHref="/login" />);
    fireEvent.change(getEmailInput(), { target: { value: "user@test.com" } });
    fireEvent.click(getSubmitButton());
    expect((await screen.findByRole("link", { name: "← Back to login" })).getAttribute("href")).toBe("/login");
  });

  it("does not claim a recovery request succeeded without a handler", () => {
    render(<ForgotPasswordPage title="Reset password" />);
    expect(getSubmitButton()).toBeDisabled();
    fireEvent.submit(getEmailInput().closest("form")!);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("waits for the app request and rejects duplicate submits", async () => {
    let finish!: () => void;
    const onSubmit = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    render(<ForgotPasswordPage title="Reset password" onSubmit={onSubmit} />);
    fireEvent.change(getEmailInput(), { target: { value: "user@test.com" } });
    const form = getEmailInput().closest("form")!;
    fireEvent.click(getSubmitButton());
    fireEvent.submit(form);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(getSubmitButton()).toBeDisabled();
    expect(screen.queryByRole("status")).toBeNull();
    finish();
    expect(await screen.findByRole("status")).toHaveTextContent("If an account exists");
  });

  it("sanitizes request failures and permits retry", async () => {
    const failure = new Error("internal service details");
    const onSubmit = vi.fn().mockRejectedValueOnce(failure).mockResolvedValueOnce(undefined);
    const onError = vi.fn();
    render(<ForgotPasswordPage title="Reset password" onSubmit={onSubmit} onError={onError} />);
    fireEvent.change(getEmailInput(), { target: { value: "user@test.com" } });
    fireEvent.click(getSubmitButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to complete the request. Try again.");
    expect(screen.queryByText(failure.message)).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(onError).toHaveBeenCalledWith(failure);
    fireEvent.click(getSubmitButton());
    expect(await screen.findByRole("status")).toHaveTextContent("If an account exists");
  });

  it("renders custom button text", () => {
    render(<ForgotPasswordPage title="Reset password" footer={forgotFooter} buttonText="Reset now" />);
    expect(getSubmitButton()).toHaveTextContent("Reset now");
  });
});

describe("ResetPasswordPage", () => {
  const newPasswordInput = () => screen.getByLabelText("New password");
  const confirmInput = () => screen.getByLabelText("Confirm new password");
  const resetButton = () => screen.getByRole("button", { name: /Reset password|Resetting/ });

  it("renders the completion form when a token is present", () => {
    render(<ResetPasswordPage token="tok_123" title="Choose a new password" />);
    expect(screen.getByRole("heading", { name: "Choose a new password" })).toBeInTheDocument();
    expect(newPasswordInput()).toBeInTheDocument();
    expect(confirmInput()).toBeInTheDocument();
    expect(resetButton()).toBeInTheDocument();
  });

  it("does not submit or claim success without an application handler", () => {
    render(<ResetPasswordPage token="tok_123" title="Reset password" />);
    expect(resetButton()).toBeDisabled();
    expect(newPasswordInput()).toBeDisabled();
    fireEvent.change(newPasswordInput(), { target: { value: "example-password" } });
    fireEvent.change(confirmInput(), { target: { value: "example-password" } });
    fireEvent.submit(newPasswordInput().closest("form")!);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("uses new-password autocomplete for password managers", () => {
    render(<ResetPasswordPage title="Reset password" token="tok_123" />);
    expect(newPasswordInput()).toHaveAttribute("autocomplete", "new-password");
    expect(confirmInput()).toHaveAttribute("autocomplete", "new-password");
  });

  it("shows a neutral invalid state without a form when the token is missing", () => {
    render(<ResetPasswordPage title="Reset password" />);
    expect(screen.getByText(/invalid or has expired/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reset password/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();
  });

  it("honors a custom invalid-token message and back link", () => {
    render(
      <ResetPasswordPage title="Reset password"
        invalidTokenMessage="Link expired."
        backLinkText="Back to sign in"
        backLinkHref="/signin"
      />,
    );
    expect(screen.getByText("Link expired.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/signin");
  });

  it("validates minimum length and confirmation before submitting", () => {
    const onSubmit = vi.fn();
    render(<ResetPasswordPage title="Reset password" token="tok_123" minPasswordLength={10} onSubmit={onSubmit} />);
    fireEvent.change(newPasswordInput(), { target: { value: "short1" } });
    fireEvent.change(confirmInput(), { target: { value: "short2" } });
    fireEvent.click(resetButton());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Password must be at least 10 characters")).toBeInTheDocument();
    expect(screen.getByText("Passwords do not match")).toBeInTheDocument();

    fireEvent.change(newPasswordInput(), { target: { value: "longenough1" } });
    fireEvent.change(confirmInput(), { target: { value: "longenough1" } });
    fireEvent.click(resetButton());
    expect(onSubmit).toHaveBeenCalledWith({ token: "tok_123", password: "longenough1" });
  });

  it("associates validation errors with their inputs", () => {
    render(<ResetPasswordPage title="Reset password" token="tok_123" onSubmit={vi.fn()} />);
    fireEvent.click(resetButton());
    const error = screen.getByText("Password is required");
    expect(newPasswordInput()).toHaveAttribute("aria-describedby", error.id);
    expect(newPasswordInput()).toHaveAttribute("aria-invalid", "true");
  });

  it("clears stale field errors and accessible descriptions when either field is edited", () => {
    render(<ResetPasswordPage title="Reset password" token="tok_123" onSubmit={vi.fn()} />);
    fireEvent.change(newPasswordInput(), { target: { value: "example-password" } });
    fireEvent.change(confirmInput(), { target: { value: "different-password" } });
    fireEvent.click(resetButton());
    expect(confirmInput()).toHaveAttribute("aria-invalid", "true");
    expect(confirmInput()).toHaveAttribute("aria-describedby", screen.getByText("Passwords do not match").id);
    fireEvent.change(confirmInput(), { target: { value: "example-password" } });
    expect(confirmInput()).not.toHaveAttribute("aria-invalid");
    expect(confirmInput()).not.toHaveAttribute("aria-describedby");
    fireEvent.change(newPasswordInput(), { target: { value: "short" } });
    fireEvent.click(resetButton());
    expect(newPasswordInput()).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(newPasswordInput(), { target: { value: "example-password" } });
    expect(newPasswordInput()).not.toHaveAttribute("aria-invalid");
    expect(newPasswordInput()).not.toHaveAttribute("aria-describedby");
  });

  it("shows the app-supplied error and pending state", () => {
    render(<ResetPasswordPage title="Reset password" token="tok_123" loading error="Reset link rejected." onSubmit={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Reset link rejected.");
    expect(resetButton()).toBeDisabled();
    expect(resetButton()).toHaveTextContent("Resetting...");
  });

  it("honors the application password length policy", () => {
    const onSubmit = vi.fn();
    render(<ResetPasswordPage token="t" title="Reset password" minPasswordLength={12} passwordMaxLength={64} onSubmit={onSubmit} />);
    const password = screen.getByLabelText("New password");
    expect(password).toHaveAttribute("maxlength", "64");
    fireEvent.change(password, { target: { value: "short" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "short" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(screen.getByText("Password must be at least 12 characters")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("preserves exact password characters, blocks concurrent submits and shows success", async () => {
    let resolve!: () => void;
    const onSubmit = vi.fn(() => new Promise<void>((done) => { resolve = done; }));
    render(<ResetPasswordPage token="t" title="Reset password" onSubmit={onSubmit} />);
    const value = "  example-password  ";
    const password = screen.getByLabelText("New password");
    expect(password).toHaveAttribute("autocomplete", "new-password");
    fireEvent.change(password, { target: { value } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value } });
    const form = password.closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({ token: "t", password: value });
    expect((screen.getByRole("button", { name: "Resetting..." }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("status")).toBeNull();
    resolve();
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Your password has been reset"));
    expect(screen.queryByLabelText("New password")).toBeNull();
  });

  it("sanitizes server failure and allows retry without claiming success", async () => {
    const failure = new Error("private reset detail");
    const onSubmit = vi.fn().mockRejectedValueOnce(failure).mockResolvedValueOnce(undefined);
    const onError = vi.fn();
    render(<ResetPasswordPage token="t" title="Reset password" onSubmit={onSubmit} onError={onError} />);
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "example-password" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "example-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Unable to reset"));
    expect(onError).toHaveBeenCalledWith(failure);
    expect(screen.queryByText("private reset detail")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.change(newPasswordInput(), { target: { value: "updated-password" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(confirmInput(), { target: { value: "updated-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    await waitFor(() => expect(screen.getByRole("status")).toBeInTheDocument());
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("does not submit while application loading is true, including direct form submissions", () => {
    const onSubmit = vi.fn();
    const { rerender } = render(<ResetPasswordPage token="t" title="Reset password" onSubmit={onSubmit} />);
    fireEvent.change(newPasswordInput(), { target: { value: "example-password" } });
    fireEvent.change(confirmInput(), { target: { value: "example-password" } });
    rerender(<ResetPasswordPage token="t" title="Reset password" onSubmit={onSubmit} loading />);
    expect(resetButton()).toBeDisabled();
    fireEvent.submit(newPasswordInput().closest("form")!);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("does not submit when disabled by the application", () => {
    const onSubmit = vi.fn();
    render(<ResetPasswordPage token="t" title="Reset password" onSubmit={onSubmit} disabled />);
    const password = screen.getByLabelText("New password");
    expect(password).toBeDisabled();
    fireEvent.submit(password.closest("form")!);
    expect(onSubmit).not.toHaveBeenCalled();
  });

});

it.each([SignInPage, SignUpPage, ForgotPasswordPage, ResetPasswordPage])(
  "%s only delegates viewport sizing in embedded mode",
  (Page) => {
    const { container, rerender } = render(<Page title="Account" />);
    expect(container.firstChild).not.toHaveClass("uzi-authLayoutEmbedded");
    rerender(<Page title="Account" layout="embedded" className="host" />);
    expect(container.firstChild).toHaveClass("uzi-authLayout", "uzi-authLayoutEmbedded", "host");
  },
);

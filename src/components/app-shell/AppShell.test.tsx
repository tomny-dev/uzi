import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("keeps mobile navigation open for touches inside but dismisses on outside touch", () => {
  vi.stubGlobal("innerWidth", 390);
  vi.useFakeTimers();
  render(
    <AppShell sidebar={<nav><a href="/games">Games</a></nav>}>
      Content
    </AppShell>,
  );

  const toggle = screen.getByRole("button", { name: "Toggle navigation" });
  fireEvent.click(toggle);
  act(() => {
    vi.advanceTimersByTime(20);
  });

  fireEvent.touchMove(screen.getByText("Games"));
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  fireEvent.touchMove(screen.getByRole("complementary"));
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  fireEvent.touchMove(screen.getByRole("main"));
  expect(toggle).toHaveAttribute("aria-expanded", "false");
});

it("only takes over document scrolling while opted in", () => {
  const { container, rerender } = render(<AppShell sidebar={null}>Content</AppShell>);
  const shell = container.querySelector("[data-app-shell]");
  expect(shell).not.toHaveAttribute("data-document-layout");
  rerender(<AppShell sidebar={null} documentLayout>Content</AppShell>);
  expect(shell).toHaveAttribute("data-document-layout", "true");
  rerender(<AppShell sidebar={null} documentLayout={false}>Content</AppShell>);
  expect(shell).not.toHaveAttribute("data-document-layout");
});

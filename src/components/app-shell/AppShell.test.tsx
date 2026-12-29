import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("uses the CSS viewport at the desktop boundary even when innerWidth rounds up", () => {
  let width = 959.75;
  vi.stubGlobal("innerWidth", 960);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(min-width: 960px)" && width >= 960,
  }));
  render(<AppShell sidebar={<nav>Menu</nav>}>Content</AppShell>);
  const toggle = screen.getByRole("button", { name: "Toggle navigation" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");

  const sidebar = screen.getByRole("complementary", { hidden: true });
  expect(sidebar).toHaveAttribute("inert");

  width = 960;
  fireEvent.resize(window);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(sidebar).not.toHaveAttribute("inert");
  fireEvent.click(toggle);
  expect(sidebar).toHaveAttribute("inert");
  width = 961;
  fireEvent.resize(window);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  width = 959;
  fireEvent.resize(window);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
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

it("moves mobile focus, respects child Escape and restores focus on route changes", () => {
  vi.stubGlobal("innerWidth", 390);
  const shell = (route: string) => (
    <AppShell closeSidebarOnChangeKey={route} sidebar={
      <nav>
        <input aria-label="Search" />
        <a href="/page">Page</a>
        <button onKeyDown={event => event.preventDefault()}>Nested</button>
        <button aria-expanded="true">Expanded section</button>
      </nav>
    }>Content</AppShell>
  );
  const { rerender } = render(shell("/"));
  const toggle = screen.getByRole("button", { name: "Toggle navigation" });
  fireEvent.click(toggle);
  expect(screen.getByText("Page")).toHaveFocus();
  expect(screen.getByText("Content")).toHaveAttribute("inert");
  fireEvent.keyDown(screen.getByText("Nested"), { key: "Escape" });
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  fireEvent.keyDown(screen.getByText("Expanded section"), { key: "Escape" });
  expect(toggle).toHaveFocus();
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(toggle);
  rerender(shell("/page"));
  expect(toggle).toHaveFocus();
  expect(screen.getByText("Content")).not.toHaveAttribute("inert");
});

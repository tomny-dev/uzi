import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AccountMenu } from "./AccountMenu";

it("offers a retry after a rejected sign out", async () => {
  const signOut = vi.fn().mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce(undefined);
  render(<AccountMenu identity="person@example.org" onSignOut={signOut} />);
  fireEvent.keyDown(screen.getByRole("button"), { key: "Enter" });
  fireEvent.click(await screen.findByText("Sign out"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Please retry");
  fireEvent.click(screen.getByText("Sign out"));
  await waitFor(() => expect(signOut).toHaveBeenCalledTimes(2));
});

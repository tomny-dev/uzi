import type { Meta, StoryObj } from "@storybook/react";
import { AuthSessionsPanel, type AuthSessionSummary } from "./AuthSessionsPanel";

const meta = {
  title: "Components/AuthSessions/AuthSessionsPanel",
  component: AuthSessionsPanel,
  tags: ["autodocs"],
} satisfies Meta<typeof AuthSessionsPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

const sessions: AuthSessionSummary[] = [
  {
    id: "current",
    createdAt: "2026-12-01T09:30:00.000Z",
    expiresAt: "2026-12-15T09:30:00.000Z",
    deviceLabel: "Current device",
    current: true,
  },
  {
    id: "laptop",
    createdAt: "2026-11-20T14:00:00.000Z",
    expiresAt: "2026-12-14T14:00:00.000Z",
    deviceLabel: "MacBook Pro · Chrome",
    ipAddress: "203.0.113.7",
  },
  {
    id: "phone",
    createdAt: "2026-10-05T18:20:00.000Z",
    expiresAt: "2026-12-04T18:20:00.000Z",
    deviceLabel: "iPhone · Safari",
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15",
  },
];

const fakeRevoke = async (sessionId: string) => {
  await new Promise((resolve) => window.setTimeout(resolve, 800));
  void sessionId;
};

export const Default: Story = {
  render: () => <AuthSessionsPanel sessions={sessions} onRevoke={fakeRevoke} onRevokeOthers={fakeRevoke} />,
};

export const Empty: Story = {
  render: () => <AuthSessionsPanel sessions={[]} />,
};

export const Disabled: Story = {
  render: () => (
    <AuthSessionsPanel sessions={sessions} onRevoke={fakeRevoke} disabled />
  ),
};
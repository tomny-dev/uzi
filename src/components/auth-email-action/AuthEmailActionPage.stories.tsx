import type { Meta, StoryObj } from "@storybook/react";
import { AuthEmailActionPage } from "./AuthEmailActionPage";

// All requests are simulated locally; no identity provider or email delivery.
const simulateRequest = () => new Promise<void>((resolve) => setTimeout(resolve, 1000));

const meta = {
  title: "Components/AuthEmailActionPage",
  component: AuthEmailActionPage,
  tags: ["autodocs"],
  args: { mode: "verification", onSubmit: simulateRequest },
} satisfies Meta<typeof AuthEmailActionPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Verification: Story = {
  render: () => <AuthEmailActionPage mode="verification" initialEmail="person@example.com" onSubmit={simulateRequest} />,
};

export const Recovery: Story = {
  render: () => <AuthEmailActionPage mode="recovery" onSubmit={simulateRequest} />,
};

export const VerificationFailure: Story = {
  render: () => (
    <AuthEmailActionPage
      mode="verification"
      initialEmail="person@example.com"
      onSubmit={async () => {
        await simulateRequest();
        throw new Error("Simulated request failure");
      }}
    />
  ),
};

export const Disabled: Story = {
  render: () => <AuthEmailActionPage mode="verification" onSubmit={simulateRequest} disabled />,
};

import type { Meta, StoryObj } from "@storybook/react";
import { ResetPasswordPage } from "./AuthPages";

const meta = {
  title: "Components/AuthPages/ResetPasswordPage",
  component: ResetPasswordPage,
  tags: ["autodocs"],
} satisfies Meta<typeof ResetPasswordPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => <ResetPasswordPage token="recovery-token" onSubmit={async () => { /* Simulated Storybook reset. */ }} />,
};

export const InvalidToken: Story = {
  render: () => <ResetPasswordPage />,
};

export const CustomText: Story = {
  render: () => (
    <ResetPasswordPage
      token="recovery-token"
      title="Choose a new password"
      subtitle="Your new password must be at least 10 characters."
      minPasswordLength={10}
      onSubmit={async () => { /* Simulated Storybook reset. */ }}
      backLinkText="Back to sign in"
      backLinkHref="/signin"
    />
  ),
};

export const LoadingError: Story = {
  render: () => (
    <ResetPasswordPage
      token="recovery-token"
      loading
      error="Reset link rejected. Request a new one."
    />
  ),
};

export const Disabled: Story = {
  render: () => (
    <ResetPasswordPage token="recovery-token" disabled />
  ),
};
import type { Meta, StoryObj } from "@storybook/react";
import { AuthPage } from "./AuthPage";

const meta = {
  title: "Components/AuthPage",
  component: AuthPage,
  tags: ["autodocs"],
} satisfies Meta<typeof AuthPage>;

export default meta;
type Story = StoryObj<typeof meta>;

// No provider redirects, network requests or credentials in Storybook.
const simulateRequest = () => new Promise<void>((resolve) => setTimeout(resolve, 1000));

export const WithProviders: Story = {
  render: () => (
    <AuthPage
      onSignIn={simulateRequest}
      onSignUp={simulateRequest}
      providers={[
        { id: "google", label: "Continue with Google", onSelect: simulateRequest },
        { id: "github", label: "Continue with GitHub", onSelect: simulateRequest },
      ]}
    />
  ),
};

export const ProviderFailure: Story = {
  render: () => (
    <AuthPage
      onSignIn={simulateRequest}
      providers={[
        {
          id: "google",
          label: "Continue with Google",
          onSelect: async () => {
            await simulateRequest();
            throw new Error("Simulated provider failure");
          },
        },
      ]}
    />
  ),
};

export const VerificationNotice: Story = {
  render: () => (
    <AuthPage
      onSignIn={simulateRequest}
      onSignUp={simulateRequest}
      notice="Check your inbox for a verification link."
    />
  ),
};

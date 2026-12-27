import type { Meta, StoryObj } from "@storybook/react";
import { AppShell } from "./AppShell";
import type { AppShellProps } from "./AppShell";
import { SidebarNav } from "../sidebar-nav/SidebarNav";
import { PageContainer } from "../page-container/PageContainer";

const sidebarItems = [
  { label: "Dashboard", href: "/", active: true },
  { label: "Projects", href: "/projects" },
  { label: "Settings", href: "/settings" },
];

const meta = {
  title: "Components/AppShell",
  component: AppShell,
  tags: ["autodocs"],
} satisfies Meta<AppShellProps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <AppShell
      brand="MyApp"
      brandHref="#"
      sidebar={<SidebarNav items={sidebarItems} />}
    >
      <PageContainer>
        <h1>Dashboard</h1>
        <p>Main content area</p>
      </PageContainer>
    </AppShell>
  ),
};

export const FullDashboardLayout: Story = {
  render: () => (
    <AppShell
      brand="MyApp"
      brandHref="#"
      showThemeToggle
      sidebar={
        <SidebarNav
          items={[
            { label: "Dashboard", href: "/", active: true },
            { label: "Projects", href: "/projects" },
            { label: "Settings", href: "/settings" },
          ]}
        />
      }
    >
      <PageContainer>
        <h1>Full Dashboard</h1>
        <p>Responsive app shell with sidebar and top bar.</p>
        <div style={{ marginTop: "1rem", display: "flex", gap: "0.5rem" }}>
          <div style={{ padding: "1rem", background: "var(--muted)", borderRadius: "8px", flex: 1 }}>
            <h3 style={{ margin: "0 0 0.5rem 0" }}>Stats</h3>
            <p style={{ margin: 0 }}>Content placeholder</p>
          </div>
          <div style={{ padding: "1rem", background: "var(--muted)", borderRadius: "8px", flex: 1 }}>
            <h3 style={{ margin: "0 0 0.5rem 0" }}>Activity</h3>
            <p style={{ margin: 0 }}>Content placeholder</p>
          </div>
        </div>
      </PageContainer>
    </AppShell>
  ),
};

export const CustomSidebarWidth: Story = {
  render: () => (
    <AppShell
      brand="MyApp"
      sidebarWidth={320}
      sidebar={<SidebarNav items={sidebarItems} />}
    >
      <PageContainer>
        <p>Custom sidebar width: 320px</p>
      </PageContainer>
    </AppShell>
  ),
};

export const ResponsiveSidebar: Story = {
  render: () => (
    <AppShell
      brand="MyApp"
      brandHref="#"
      sidebar={<SidebarNav items={sidebarItems} />}
      onSidebarToggle={(open) => {
        // In Storybook, we can just log the state
        console.log("Sidebar open:", open);
      }}
    >
      <PageContainer>
        <p>Resize the browser to see responsive behavior.</p>
        <p>On mobile (&lt;960px), the sidebar collapses and a hamburger menu appears.</p>
      </PageContainer>
    </AppShell>
  ),
};

export const WithTopbarContent: Story = {
  render: () => (
    <AppShell
      brand="MyApp"
      topbarStart={<span style={{ fontSize: "0.875rem", color: "var(--muted-foreground)" }}>Home</span>}
      topbarEnd={<span style={{ fontSize: "0.875rem" }}>user@example.com</span>}
      sidebar={<SidebarNav items={sidebarItems} />}
    >
      <PageContainer>
        <p>Top bar with custom start/end content</p>
      </PageContainer>
    </AppShell>
  ),
};

export const MobileDocument: Story = {
  parameters: { layout: "fullscreen", docs: { story: { inline: false } } },
  render: () => (
    <AppShell documentLayout brand="Dashboard" sidebar={<SidebarNav items={sidebarItems} />}>
      <div style={{ minHeight: "200vh" }}>Scroll the main pane</div>
      <div>Last row</div>
    </AppShell>
  ),
  play: async ({ canvasElement }) => {
    const doc = canvasElement.ownerDocument;
    const main = canvasElement.querySelector("main");
    if (!main || !doc.defaultView) throw new Error("Missing shell viewport");
    const legacy = doc.createElement("style");
    doc.head.append(legacy);
    try {
      // Model a consumer whose 100vh exceeds the visible area by the toolbar height.
      for (const delta of [52, 0, 52]) {
        legacy.textContent = `body { min-height: calc(100vh + ${delta}px); }`;
        const height = doc.defaultView.innerHeight;
        if (doc.documentElement.scrollHeight > height + 1 || Math.abs(main.getBoundingClientRect().bottom - height) > 1) {
          throw new Error("The document must fit the viewport as browser controls change");
        }
        main.scrollTop = main.scrollHeight;
        if (main.scrollTop === 0 || main.scrollHeight - main.scrollTop > main.clientHeight + 1) {
          throw new Error("The last row must be reachable inside the shell");
        }
      }
    } finally {
      legacy.remove();
      main.scrollTop = 0;
    }
  },
};

import { createRoot } from "react-dom/client";
import { useState } from "react";
import {
  AccountMenu, AIChatDock, AppShell, DropdownMenuItem, FloatingActionButton,
  MarketingContainer, MarketingLayout, SpeedDial, ThemeProvider, TopBar, useChatLauncher,
} from "@tomny-dev/uzi";
import "@tomny-dev/uzi/styles.css";

function Preview({ kind, theme }) {
  const [open, setOpen] = useState(false);
  const chat = useChatLauncher({ open, onOpenChange: setOpen, id: "chat" });
  const account = (
    <AccountMenu identity={("long-name-").repeat(10) + "@example.org"}
      label="Account" avatarOnly={kind === "credits"} onSignOut={() => new Promise(() => {})}>
      <DropdownMenuItem>Settings</DropdownMenuItem>
    </AccountMenu>
  );
  const marketing = kind === "portfolio";
  const dial = kind === "dial";
  const header = kind === "header";
  return (
    <ThemeProvider theme={theme} disableStorage>
      {marketing ? (
        <MarketingLayout>
          <TopBar brand="Portfolio" actions={<a href="#work">Work</a>} />
          <main><MarketingContainer><section id="work" data-uzi-section>Projects</section></MarketingContainer></main>
          <footer>Footer</footer>
        </MarketingLayout>
      ) : (
        <AppShell documentLayout brand="A very long product name that should yield space"
          brandHref="/" compactBrand="App" showThemeToggle
          sidebar={<nav><a href="#page">Page</a></nav>}
          topbarStart={kind === "search" && <input aria-label="Search" style={{ width: "16rem" }} />}
          topbarEnd={<>
            {kind === "credits" && <button>99K</button>}
            {header && <button {...chat.buttonProps}>Ask</button>}
            {account}
          </>}>
          <div id="page" style={{height: "160vh"}}>Content</div>
        </AppShell>
      )}
      {dial && !open && (matchMedia("(max-width:640px)").matches
        ? <SpeedDial id={chat.speedDialId} label="Actions" closeLabel="Close"
            actions={[{ id: "ask", icon: "?", label: "Ask", onSelect: chat.onSelect }]} />
        : <FloatingActionButton {...chat.buttonProps} icon="?" label="Ask" />)}
      {(header || dial) && <AIChatDock title="Assistant" {...chat.dockProps}>Chat</AIChatDock>}
    </ThemeProvider>
  );
}

const root = createRoot(document.querySelector("#root"));
window.preview = (kind, theme) => root.render(<Preview key={kind + theme} kind={kind} theme={theme} />);

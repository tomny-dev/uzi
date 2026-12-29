import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

// Keep the unpacked package local to this fixture. Resolve its runtime
// dependencies through the frozen workspace and explicitly select React.
const dir = fileURLToPath(new URL(".", import.meta.url));
const temp = mkdtempSync(dir + "node_modules/check-");
const pkg = temp + "/node_modules/@tomny-dev/uzi";
let browser;
try {
  mkdirSync(pkg, { recursive: true });
  const archive = execFileSync("npm", ["pack", "--silent", "--ignore-scripts", "--pack-destination", temp],
    { encoding: "utf8" }).trim();
  execFileSync("tar", ["-xzf", temp + "/" + archive, "--strip-components=1", "-C", pkg]);
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const page = await browser.newPage();
  page.setDefaultTimeout(3500);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  for (const version of [18, 19]) {
    const alias = Object.fromEntries(["react", "react-dom"].map(name =>
      [name, dir + "node_modules/" + name + (version === 18 ? "18" : "")]));
    const out = temp + "/preview.js";
    await build({
      absWorkingDir: temp, entryPoints: [dir + "fixture.jsx"], bundle: true, jsx: "automatic",
      nodePaths: [temp + "/node_modules"], alias, outfile: out,
      define: { "process.env.NODE_ENV": '"production"' },
    });
    await page.goto("about:blank");
    await page.setContent('<div id="root"></div>');
    await page.addStyleTag({ path: temp + "/preview.css" });
    await page.addStyleTag({ content: "@layer utilities { .spacing-test { padding: 12px } } * { transition: none !important; animation: none !important; }" });
    await page.addScriptTag({ path: out });
    for (const width of [320, 390, 768, 959, 960, 961, 1440, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      for (const kind of ["header", "workspace", "credits", "search", "dial", "portfolio"]) {
        for (const theme of ["dark", "light"]) {
          const label = [version, width, kind, theme].join("/");
          await page.evaluate(([kind, theme]) => window.preview(kind, theme), [kind, theme]);
          await page.waitForFunction(([theme, marketing, desktop]) =>
            document.documentElement.dataset.uziTheme === theme && (marketing
              ? !!document.querySelector("footer")
              : document.querySelector("[data-app-shell]")?.dataset.desktop === String(desktop)),
          [theme, kind === "portfolio", width >= 960]);
          const issues = await page.evaluate(() => {
            const failed = [];
            const bar = document.querySelector("header");
            if (document.documentElement.scrollWidth > innerWidth || bar.scrollWidth > innerWidth) failed.push("overflow");
            const controls = [...bar.querySelectorAll("button,a,input")].map(el => el.getBoundingClientRect()).sort((a,b) => a.x-b.x);
            for (const [i, rect] of controls.entries()) {
              if (rect.width < 20 || rect.left < 0 || rect.right > innerWidth + 1 ||
                  rect.bottom > bar.getBoundingClientRect().bottom + 1 ||
                  rect.left < (controls[i-1]?.right ?? 0) - 1) failed.push("clipped control " + i);
            }
            const footer = document.querySelector("footer");
            if (footer && Math.abs(footer.getBoundingClientRect().bottom - innerHeight) > 1) failed.push("footer");
            const test = document.createElement("div");
            test.className = "spacing-test";
            document.body.append(test);
            if (getComputedStyle(test).paddingTop !== "12px") failed.push("reset");
            test.remove();
            return failed;
          });
          assert.deepEqual(issues, [], label);
          if (kind === "workspace") {
            const toggle = page.getByLabel("Toggle navigation");
            if (width < 960) {
              await toggle.press("Enter");
              await page.waitForSelector("aside a:focus");
              await page.keyboard.press("Escape");
              await page.waitForSelector("aside[inert]");
              assert(await toggle.evaluate(el => el === document.activeElement), label);
            }
            await page.getByRole("button", {name: "Account"}).press("Enter");
            await page.waitForSelector('[role="menu"]');
            assert(await page.locator('[role="menu"]').evaluate(el => el.scrollWidth <= el.clientWidth), label);
            await page.getByText("Sign out", { exact: true }).click();
            await page.waitForSelector('header button[aria-busy="true"]');
          }
          if (kind === "header" || kind === "dial") {
            await page.locator("#chat").press("Enter");
            if (kind === "dial" && width < 641) await page.getByLabel("Ask", {exact:true}).click();
            await page.waitForSelector('section[role="dialog"]:focus');
            if (width < 641) {
              await page.keyboard.press("Shift+Tab");
              await page.waitForSelector('section[role="dialog"] button:focus');
            }
            await page.keyboard.press("Escape");
            await page.waitForSelector("#chat:focus");
          }
          assert.deepEqual(errors, [], label);
        }
      }
      console.log("PASS React", version, width, "px, six layouts, both themes");
    }
  }
} finally {
  await browser?.close();
  rmSync(temp, { recursive: true, force: true });
}

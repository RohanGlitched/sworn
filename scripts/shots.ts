// Screenshots of the key screens at 1440 and 390, light and dark, into shots/ (gitignored).
// Usage: npm run shots -- [baseUrl] [page names...]
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const base = process.argv[2]?.startsWith("http") ? process.argv[2] : "http://localhost:3101";
const only = process.argv.slice(2).filter((a) => !a.startsWith("http"));
const PAGES: { name: string; path: string; waitFor?: string }[] = [
  { name: "landing", path: "/", waitFor: "All 6 claims checked" },
  { name: "ruling-jito", path: "/filings/jito" },
  { name: "register", path: "/register" },
  { name: "notices", path: "/notices" },
  { name: "agent", path: "/agent" },
  { name: "docs", path: "/docs" },
];

async function main() {
  const out = path.join(process.cwd(), "shots");
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const p of PAGES.filter((x) => !only.length || only.includes(x.name))) {
    for (const width of [1440, 390]) {
      for (const scheme of ["light", "dark"] as const) {
        const ctx = await browser.newContext({ viewport: { width, height: width > 800 ? 900 : 844 }, colorScheme: scheme, deviceScaleFactor: 1 });
        const page = await ctx.newPage();
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
        await page.goto(base + p.path, { waitUntil: "networkidle", timeout: 90_000 });
        if (p.waitFor) {
          await page.evaluate(() => window.scrollTo(0, 200));
          await page.getByText(p.waitFor).first().waitFor({ timeout: 45_000 }).catch(() => errors.push("timeout waiting for: " + p.waitFor));
          await page.waitForTimeout(900);
          await page.evaluate(() => window.scrollTo(0, 0));
        }
        const sw = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, h: document.documentElement.scrollHeight }));
        const file = path.join(out, `${p.name}-${width}-${scheme}.png`);
        await page.screenshot({ path: file, fullPage: true });
        // also the first screen for quick review
        await page.screenshot({ path: file.replace(".png", "-top.png"), fullPage: false });
        if (p.name === "ruling-jito") {
          const btn = page.locator("button.open", { hasText: "Exhibit" }).nth(3);
          await btn.scrollIntoViewIfNeeded();
          await btn.click();
          await page.waitForTimeout(400);
          await page.screenshot({ path: file.replace(".png", "-exhibit.png"), fullPage: false });
          await page.keyboard.press("Escape");
        }
        console.log(`${p.name} ${width} ${scheme}: height ${sw.h}${sw.sw > sw.cw ? ` SIDEWAYS SCROLL ${sw.sw}>${sw.cw}` : ""}${errors.length ? " errors: " + errors.join(" | ").slice(0, 300) : ""}`);
        await ctx.close();
      }
    }
  }
  await browser.close();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});

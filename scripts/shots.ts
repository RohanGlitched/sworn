// Screenshots of the key screens at 1440 and 390, into shots/r3/ (gitignored).
// Usage: npx tsx scripts/shots.ts [baseUrl] [shot names...] [--dark|--light|--both]
// Each shot also reports page height and any sideways scroll (scrollWidth > innerWidth).
import { chromium, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const base = args.find((a) => a.startsWith("http")) ?? "http://localhost:3101";
const schemeArg = args.find((a) => a.startsWith("--")) ?? "--dark";
const only = args.filter((a) => !a.startsWith("http") && !a.startsWith("--"));
const schemes: ("light" | "dark")[] = schemeArg === "--both" ? ["dark", "light"] : schemeArg === "--light" ? ["light"] : ["dark"];

type Shot = { name: string; path: string; full?: boolean; act?: (p: Page, w: number) => Promise<void>; times?: number[]; widths?: number[] };

const SHOTS: Shot[] = [
  // the hero, at about 1 s and 3 s after navigation
  { name: "hero", path: "/", times: [1000, 3000] },
  { name: "home", path: "/", full: true },
  { name: "chapter", path: "/", act: async (p) => {
      const top = await p.evaluate(() => {
        const el = document.getElementById("chapter")!;
        return el.getBoundingClientRect().top + window.scrollY;
      });
      for (const f of [0.3, 0.5, 0.7]) {
        await p.evaluate(([t, k]) => {
          const el = document.getElementById("chapter")!;
          window.scrollTo(0, t + (el.offsetHeight - innerHeight) * k);
        }, [top, f] as [number, number]);
        await p.waitForTimeout(900);
        await p.screenshot({ path: out(`chapter-${Math.round(f * 100)}`, p) });
      }
    } },
  { name: "filing-jito", path: "/filings/jito", full: true },
  { name: "filing-cloud", path: "/filings/cloud", full: true },
  { name: "filing-streamflow", path: "/filings/streamflow", full: true },
  { name: "register", path: "/register", full: true },
  { name: "notices", path: "/notices", full: true },
  { name: "notice-review", path: "/notices/N-0003", full: true },
  { name: "notice-withdrawn", path: "/notices/N-0008", full: true },
  { name: "agent", path: "/agent", act: async (p) => {
      await p.waitForTimeout(6000);
      await p.locator("#bench").scrollIntoViewIfNeeded().catch(() => {});
      await p.screenshot({ path: out("agent-bench", p) });
    } },
  { name: "docs-search", path: "/docs", act: async (p) => {
      const box = p.locator('input[type="search"]').first();
      await box.fill("supply");
      await p.waitForTimeout(400);
      await box.press("ArrowDown");
      await box.press("ArrowDown");
      await p.screenshot({ path: out("docs-search", p) });
      await box.press("Enter");
      await p.waitForTimeout(800);
      const st = await p.evaluate(() => ({ y: Math.round(window.scrollY), hash: location.hash }));
      console.log("  docs Enter ->", JSON.stringify(st));
      await p.screenshot({ path: out("docs-search-after", p) });
    } },
  { name: "palette-miss", path: "/register", act: async (p) => {
      await p.keyboard.press("Control+K");
      await p.waitForTimeout(300);
      await p.keyboard.type("zzzz");
      await p.waitForTimeout(300);
      await p.screenshot({ path: out("palette-miss", p) });
      await p.keyboard.press("Escape");
      await p.keyboard.press("Control+K");
      await p.keyboard.type("str");
      await p.waitForTimeout(300);
      await p.screenshot({ path: out("palette-hit", p) });
    } },
];

const dir = path.join(process.cwd(), "shots", "r3");
let cur = { w: 0, scheme: "dark" };
function out(name: string, _p?: Page) {
  return path.join(dir, `${name}-${cur.w}-${cur.scheme}.png`);
}

async function main() {
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch();
  for (const s of SHOTS.filter((x) => !only.length || only.includes(x.name))) {
    for (const width of s.widths ?? [1440, 390]) {
      for (const scheme of schemes) {
        cur = { w: width, scheme };
        const ctx = await browser.newContext({ viewport: { width, height: width > 800 ? 900 : 844 }, colorScheme: scheme, deviceScaleFactor: 1 });
        const page = await ctx.newPage();
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
        const t0 = Date.now();
        if (s.times) {
          await page.goto(base + s.path, { waitUntil: "commit", timeout: 120_000 });
          for (const t of s.times) {
            const wait = t - (Date.now() - t0);
            if (wait > 0) await page.waitForTimeout(wait);
            await page.screenshot({ path: out(`${s.name}-t${t}`) });
          }
        } else {
          await page.goto(base + s.path, { waitUntil: "networkidle", timeout: 120_000 }).catch(() => {});
          await page.waitForTimeout(1200);
          if (s.full !== undefined) await page.screenshot({ path: out(s.name), fullPage: !!s.full });
          await page.screenshot({ path: out(s.name + "-top") });
          if (s.act) await s.act(page, width);
        }
        const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, h: document.documentElement.scrollHeight }));
        console.log(`${s.name} ${width} ${scheme}: height ${m.h}${m.sw > m.iw ? ` SIDEWAYS ${m.sw}>${m.iw}` : " no sideways scroll"}${errors.length ? " errors: " + errors.join(" | ").slice(0, 300) : ""}`);
        if (m.sw > m.iw) {
          // name the innermost elements that stick out, to fix them
          const who = await page.evaluate(() => {
            const els = [...document.querySelectorAll("body *")] as HTMLElement[];
            const out = els.filter((e) => e.getBoundingClientRect().right > innerWidth + 1 || (e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 && getComputedStyle(e).overflowX === "visible"));
            return out.filter((e) => !out.some((o) => o !== e && e.contains(o))).slice(0, 5).map((e) => `${e.tagName}.${e.className} r=${Math.round(e.getBoundingClientRect().right)} "${(e.textContent || "").slice(0, 60)}"`);
          });
          console.log("  sticks out: " + who.join(" | "));
        }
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

// README screens into docs/screens/ (1440 wide, light). Usage: npx tsx scripts/readme-screens.ts [baseUrl]
import { chromium } from "@playwright/test";
import fs from "node:fs";
async function main() {
  const base = process.argv[2] ?? "https://sworn-three.vercel.app";
  const b = await chromium.launch({ executablePath: process.env.PW_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  fs.mkdirSync("docs/screens", { recursive: true });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: "light", reducedMotion: "reduce" });
  const pg = await ctx.newPage();
  const shots: [string, string, ((p: typeof pg) => Promise<void>)?][] = [
    ["home", "/"],
    ["register", "/register"],
    ["filing-streamflow", "/filings/streamflow"],
    ["docs", "/docs"],
    ["accuracy", "/accuracy"],
    ["demo", "/demo", async (p) => { await p.locator(".bd").first().scrollIntoViewIfNeeded(); await p.mouse.wheel(0, -200); }],
    ["agent", "/agent"],
  ];
  for (const [name, path, act] of shots) {
    await pg.goto(base + path, { waitUntil: "networkidle", timeout: 90_000 });
    await pg.waitForTimeout(1500);
    if (act) await act(pg);
    await pg.waitForTimeout(500);
    await pg.screenshot({ path: `docs/screens/${name}.png` });
    console.log(name);
  }
  await b.close();
}
main();

// README screens into docs/screens/ (1440 wide, light). Usage: npx tsx scripts/readme-screens.ts [baseUrl]
import { chromium } from "@playwright/test";
async function main() {
  const base = process.argv[2] ?? "http://localhost:3101";
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: "light", reducedMotion: "reduce" });
  const pg = await ctx.newPage();
  const shots: [string, string, ((p: typeof pg) => Promise<void>)?][] = [
    ["home", "/", async (p) => { await p.getByText("All 6 claims checked").first().waitFor({ timeout: 90_000 }).catch(() => {}); }],
    ["register", "/register"],
    ["ruling-streamflow", "/filings/streamflow#streamflow-c08", async (p) => { await p.locator("#streamflow-c08").scrollIntoViewIfNeeded(); await p.mouse.wheel(0, -120); }],
    ["notices", "/notices"],
    ["demo", "/demo", async (p) => { await p.getByText("Stage the breach").first().scrollIntoViewIfNeeded(); await p.mouse.wheel(0, -200); }],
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

// Renders docs/cover.png: crops a public ruling (Streamflow, a burn) (dev server on 3101) into docs/cover/cover.html.
import { chromium } from "@playwright/test";
import path from "node:path";
import { pathToFileURL } from "node:url";
async function main() {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  await pg.goto("http://localhost:3101/filings/streamflow", { waitUntil: "networkidle" });
  await pg.waitForTimeout(800);
  const doc = (await pg.locator(".ruled").first().boundingBox())!;
  const a = (await pg.locator("#streamflow-c08").boundingBox())!;
  await pg.screenshot({ path: "shots/crop-cover.png", clip: { x: doc.x, y: a.y - 70, width: 1440 - doc.x - 40, height: 1250 }, fullPage: true });
  const c = await b.newContext({ viewport: { width: 1800, height: 1000 }, deviceScaleFactor: 1 });
  const p2 = await c.newPage();
  await p2.goto(pathToFileURL(path.resolve("docs/cover/cover.html")).href);
  await p2.waitForTimeout(600);
  await p2.screenshot({ path: "docs/cover.png" });
  await b.close();
}
main();

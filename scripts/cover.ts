// Renders docs/cover.png from a public ruling on the live site (Streamflow's burn, never a held claim).
// Usage: npx tsx scripts/cover.ts [baseUrl]   (default: the production site)
import { chromium } from "@playwright/test";
import fs from "node:fs";
async function main() {
  const base = process.argv[2] ?? "https://sworn-three.vercel.app";
  const b = await chromium.launch({ executablePath: process.env.PW_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: "dark", reducedMotion: "reduce" });
  const pg = await ctx.newPage();
  await pg.goto(`${base}/filings/streamflow`, { waitUntil: "networkidle", timeout: 90_000 });
  await pg.waitForTimeout(1500);
  const shot = (await pg.screenshot({ clip: { x: 60, y: 345, width: 1320, height: 545 } })).toString("base64");
  fs.mkdirSync("docs", { recursive: true });
  const html = `<!doctype html><meta charset="utf-8"><style>
  html,body{margin:0;width:1800px;height:1000px;background:#08090a;color:#f7f8f8;font-family:Inter,Segoe UI,Arial,sans-serif;overflow:hidden}
  .g{position:absolute;inset:0;background:radial-gradient(900px 420px at 50% -80px,rgba(120,119,255,.28),transparent 70%)}
  h1{position:absolute;left:0;right:0;top:92px;text-align:center;font-size:84px;letter-spacing:-.04em;margin:0;font-weight:600;line-height:1.02}
  p{position:absolute;left:0;right:0;top:300px;text-align:center;font-size:28px;color:#a1a5ad;margin:0}
  .w{position:absolute;left:210px;top:400px;width:1380px;border-radius:16px;border:1px solid #2a2d33;box-shadow:0 40px 120px rgba(0,0,0,.6);overflow:hidden}
  .w img{display:block;width:100%}
  </style><div class="g"></div><h1>Token disclosures,<br>checked against the chain</h1><p>Sworn rules every checkable claim in Solana token filings against Coingecko and the chain, and seals each ruling.</p><div class="w"><img src="data:image/png;base64,${shot}"></div>`;
  const c2 = await b.newContext({ viewport: { width: 1800, height: 1000 } });
  const p2 = await c2.newPage();
  await p2.setContent(html);
  await p2.waitForTimeout(500);
  await p2.screenshot({ path: "docs/cover.png" });
  await b.close();
}
main();

import Link from "next/link";
import type { Metadata } from "next";
import { getSeal } from "@/lib/server/data";
import { getStore } from "@/lib/core/store";
import { explorerAccount, explorerTx, short } from "@/lib/view/ui";
import { STAGE_AMOUNT, MAX_PER_DAY } from "@/lib/core/demo";
import { fmtInt } from "@/lib/core/numbers";
import { demoFacts } from "@/app/_lib/home";
import { PageHead } from "@/components/ui/PageHead";
import { I, type IconName } from "@/components/ui/Icons";
import { Pill } from "@/components/ui/verdict";
import { BreachDemo } from "@/components/home/BreachDemo";
import { MyRunRow } from "@/components/home/MyRunRow";
import type { DemoRun } from "@/lib/core/demo";

interface DemoToken {
  mint: string;
  supply: number;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  feePayer: string;
  wallets: Record<string, { owner: string; tokenAccount: string; initial: number }>;
  setupTxs: Record<string, string>;
}
interface Stat {
  n: number;
  median: number;
  p90: number;
  min: number;
  max: number;
}
const WALLET_NAME: Record<string, string> = { treasury: "Treasury", team: "Team vesting, locked to 30 June 2027", mm: "Market-maker loan", reserve: "Reserve", exchange: "Exchange, receives the staged transfer" };

export const revalidate = 60;
export const metadata: Metadata = { title: "Demonstration", description: "How Sworn stages and catches a breach on its own labelled devnet token." };

const s = (ms?: number) => (typeof ms === "number" ? `${(ms / 1000).toFixed(ms < 1000 ? 2 : 1)} s` : "");

const STEPS: { ic: IconName; k: string; b: string }[] = [
  { ic: "lock", k: "Stage the breach", b: `Sworn's own key moves ${fmtInt(STAGE_AMOUNT)} EXHBT from the team vesting wallet to the exchange wallet. You sign nothing.` },
  { ic: "eye", k: "The watcher sees it", b: "A subscription to the team wallet's token account fires on the transfer; a poll every 20 seconds backs it up." },
  { ic: "gavel", k: "The examiner rules", b: "Rule W-202 (a locked wallet hasn't moved) turns from Holds to Breached, with the transfer as its exhibit." },
  { ic: "seal", k: "Notice and seal", b: "The crier files a notice and the notary writes a devnet memo with the ruling's hash at once, not at the next hour." },
  { ic: "check", k: "Cure", b: "Two minutes later the tokens go back. The ruling returns to Holds, the notice is marked cured with the reason, the cure is sealed, and the history keeps both transactions." },
];

export default async function DemoPage() {
  const [seal, tok, raw, facts] = await Promise.all([
    getSeal(),
    getStore().readJSON<DemoToken>("public", "demo/token.json"),
    getStore()
      .readJSON<Record<string, unknown>>("public", "demo/latency.json")
      .catch(() => null),
    demoFacts(),
  ]);
  // the worker is published as the worker, never by its machine name
  const lat = raw ? { runs: raw.runs as number, detect: raw.detect as Stat | undefined, notice: raw.notice as Stat | undefined, seal: raw.seal as Stat | undefined, cureDetect: raw.cureDetect as Stat | undefined } : null;
  // the same runs, split by who started them: the site's visitors or the operator's bench
  const all = (await getStore().readJSON<DemoRun[]>("public", "demo/runs.json").catch(() => null)) ?? [];
  const q = (a: number[], p: number) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * (a.length - 1)))] : null);
  const byOrigin = ([
    ["Started from this site", all.filter((r) => !/bench/.test(r.trigger))],
    ["Operator bench", all.filter((r) => /bench/.test(r.trigger))],
  ] as [string, DemoRun[]][]).map(([k, rs]) => {
    const sealed = rs.map((r) => r.ms?.seal).filter((x): x is number => typeof x === "number");
    return { k, n: sealed.length, med: q(sealed, 0.5), p90: q(sealed, 0.9) };
  });
  const rows = lat
    ? ([
        ["Watcher sees the change", lat.detect],
        ["Notice filed", lat.notice],
        ["Seal confirms on devnet", lat.seal],
        ["Cure seen", lat.cureDetect],
      ] as [string, Stat | undefined][]).filter((r): r is [string, Stat] => !!r[1])
    : [];

  return (
    <>
      <PageHead
        variant="feature"
        aside={
          lat?.seal ? (
            <>
              <b>{(lat.seal.median / 1000).toFixed(1)} s</b>
              <span>median from a breach to a sealed notice, over {lat.runs} runs</span>
            </>
          ) : undefined
        }
        crumb={[{ href: "/", label: "Home" }, { label: "Demonstration" }]}
        title="Watch a breach get caught"
        lede="Real breaches can't be summoned on demand. So Sworn writes its own filing for its own token on Solana devnet, breaks a promise in it, and you watch the agent notice. Nothing here is a real issuer, and it never enters the register's counts."
        side={
          <Link className="btn btn-sm btn-ghost" href="/filings/sworn-demo">
            <I name="doc" />
            The demonstration filing
          </Link>
        }
      />

      <section className="pg-band">
        <div className="wrap dm-top">
          <div className="dm-live">
            <BreachDemo initial={facts.runs} amount={fmtInt(STAGE_AMOUNT)} medianMs={lat?.seal?.median} />
            <p className="dm-src">
              Live status as JSON: <a className="ln" href="/api/demo/status">/api/demo/status</a>. Read from Solana devnet RPC; Coingecko does not index devnet tokens.
            </p>
          </div>
          <aside className="panel dm-lat" aria-labelledby="lat-h">
            <div className="panel-bar">
              <I name="clock" />
              <strong id="lat-h">Measured timings</strong>
              <span className="r">{lat ? `${lat.runs} runs` : "No runs yet"}</span>
            </div>
            {rows.length ? (
              <>
                <div className="dm-big">
                  <b>{s(lat?.seal?.median)}</b>
                  <span>median from the breach&apos;s confirmation to a sealed notice</span>
                </div>
                <table className="dm-tbl">
                  <thead>
                    <tr>
                      <th>From the confirmation</th>
                      <th className="n">Median</th>
                      <th className="n">p90</th>
                      <th className="n">Slowest</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(([k, v]) => (
                      <tr key={k}>
                        <td>{k}</td>
                        <td className="n">
                          <b>{s(v.median)}</b>
                        </td>
                        <td className="n">{s(v.p90)}</td>
                        <td className="n">{s(v.max)}</td>
                      </tr>
                    ))}
                    <MyRunRow medianMs={lat?.seal?.median} />
                  </tbody>
                </table>
                <table className="dm-tbl dm-origin">
                  <thead>
                    <tr>
                      <th>Sealed notice, by who started it</th>
                      <th className="n">Runs</th>
                      <th className="n">Median</th>
                      <th className="n">p90</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byOrigin.map((o) => (
                      <tr key={o.k}>
                        <td>{o.k}</td>
                        <td className="n">{o.n}</td>
                        <td className="n">
                          <b>{o.med !== null ? s(o.med) : ""}</b>
                        </td>
                        <td className="n">{o.p90 !== null ? s(o.p90) : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="dm-def">Milliseconds on the worker&apos;s clock from the moment the staged transfer confirmed on devnet. Every run counts; none is dropped from the figures.</p>
              </>
            ) : (
              <div className="empty">
                <b>No timings yet</b>The first staged breach records them.
              </div>
            )}
          </aside>
        </div>
      </section>

      <section className="pg-sec" aria-labelledby="flow-h">
        <div className="wrap">
          <div className="pg-h2">
            <h2 id="flow-h">What happens when you press the button</h2>
            <p>
              One staging every 10 minutes, at most {MAX_PER_DAY} a day, from Sworn&apos;s own devnet wallet. A queue shows the next slot.
            </p>
          </div>
          <ol className="dm-steps">
            {STEPS.map((x, i) => (
              <li key={x.k}>
                <span className="ic" aria-hidden="true">
                  <I name={x.ic} />
                </span>
                <span className="n">{i + 1}</span>
                <b>{x.k}</b>
                <p>{x.b}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="pg-sec" aria-labelledby="doc-h">
        <div className="wrap dm-doc-grid">
          <div>
            <div className="pg-h3">
              <h2 id="doc-h">The demonstration filing</h2>
            </div>
            <p className="dm-p">Written by Sworn in the shape of a Blockworks Token Transparency filing (B2 v2.0), for Solana devnet only. The claim the demonstration breaks is in §8.</p>
            <div className="panel dm-doc">
              <div className="panel-bar">
                <I name="doc" />
                <strong>Sworn Demonstration Exhibit (EXHBT)</strong>
                <span className="r">Demonstration</span>
              </div>
              <div className="dm-doc-body">
                <section>
                  <h3>§7 Initial allocation</h3>
                  <p>Treasury 600,000,000; team vesting 250,000,000; market-maker loan 10,000,000; reserve 140,000,000. Total 1,000,000,000 EXHBT.</p>
                </section>
                <section className="hl">
                  <h3>§8 Vesting</h3>
                  <p>Team vesting wallet: 250,000,000 EXHBT, locked, no transfers before 30 June 2027.</p>
                  <div className="dm-claim">
                    <span className="c-rule">W-202</span>
                    <span>Locked wallet hasn&apos;t moved</span>
                    <Pill v="holds" />
                    <span className="faint">until a staging, then</span>
                    <Pill v="breached" />
                  </div>
                </section>
                <section>
                  <h3>§11 Wallets</h3>
                  <p>Treasury, team vesting, market-maker loan and reserve wallets, each with its address, all held by Sworn&apos;s own keys, and an exchange wallet that receives the staged transfer.</p>
                </section>
                <section>
                  <h3>§19 Token</h3>
                  <p>Token-2022 mint with metadata. Mint authority revoked and freeze authority unset after the single mint.</p>
                </section>
              </div>
            </div>
            <Link className="tlink dm-more" href="/filings/sworn-demo">
              The demo filing and its rulings <I name="arrow" />
            </Link>
          </div>
          <div>
            <div className="pg-h3">
              <h2>What is real and what is staged</h2>
            </div>
            <ul className="dm-list">
              <li>
                <I name="check" />
                <span>
                  <b>Real:</b> the transactions, the watcher, the verifier, the notice and the seal, all on Solana devnet.
                </span>
              </li>
              <li>
                <I name="layers" />
                <span>
                  <b>Staged:</b> the filing and the breach. Sworn wrote both, and both are labelled wherever they appear.
                </span>
              </li>
              <li>
                <I name="coins" />
                <span>The token has no market and no value. No liquidity pool is created, so nobody can buy it.</span>
              </li>
              <li>
                <I name="shield" />
                <span>It never enters the register&apos;s counts of real filings.</span>
              </li>
            </ul>
            <div className="pg-h3 dm-h3b">
              <h2>Devnet budget</h2>
            </div>
            <p className="dm-p">
              The mint with metadata, five token accounts, the single mint and the revocation cost 0.0054 devnet SOL (measured). Each breach-and-cure run is four transactions: two transfers and two memos.
            </p>
            <p className="dm-p">
              Notary: {seal?.signer ? <a className="ln mono" href={explorerAccount(seal.signer, "devnet")}>{short(seal.signer, 6)}</a> : "not set"}. <Link className="ln" href="/docs#verify">How seals work</Link>.
            </p>
          </div>
        </div>
      </section>

      {tok ? (
        <section className="pg-sec" aria-labelledby="tok-h">
          <div className="wrap">
            <div className="pg-h2">
              <h2 id="tok-h">The token and its wallets</h2>
              <p>
                Mint <a className="ln mono" href={explorerAccount(tok.mint, "devnet")}>{short(tok.mint, 6)}</a>, {fmtInt(tok.supply)} EXHBT. Mint authority {tok.mintAuthority ? short(tok.mintAuthority, 4) : "revoked"}
                {tok.setupTxs.revokeMint ? (
                  <>
                    {" "}
                    in <a className="ln" href={explorerTx(tok.setupTxs.revokeMint, "devnet")}>this transaction</a>
                  </>
                ) : null}
                , freeze authority {tok.freezeAuthority ? short(tok.freezeAuthority, 4) : "none"}. Fees are paid by the devnet notary.
              </p>
            </div>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Wallet</th>
                    <th>Owner on devnet</th>
                    <th className="n">At setup, EXHBT</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(tok.wallets).map(([k, w]) => (
                    <tr key={k}>
                      <td>
                        <b>{WALLET_NAME[k] ?? k}</b>
                      </td>
                      <td>
                        <a className="ln mono" href={explorerAccount(w.owner, "devnet")}>
                          {short(w.owner, 6)}
                        </a>
                      </td>
                      <td className="n">{fmtInt(w.initial)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}

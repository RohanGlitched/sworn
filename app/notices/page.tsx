import Link from "next/link";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { NoticeCard } from "@/components/NoticeCard";
import { Attribution } from "@/components/Attribution";
import { STANDING_DISCLAIMER } from "@/lib/core/types";
import { getNotices } from "@/lib/server/data";
import type { Notice } from "@/lib/core/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Notices", description: "Every claim that differs from the chain, doesn't add up, or changed since filing." };

const KINDS: { k: Notice["kind"] | "" | "withdrawn"; label: string }[] = [
  { k: "", label: "All" },
  { k: "differs", label: "Differs" },
  { k: "doesnt_add_up", label: "Doesn't add up" },
  { k: "changed", label: "Changed since filing" },
  { k: "breached", label: "Breached" },
  { k: "withdrawn", label: "Withdrawn" },
];

export default async function NoticesPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind } = await searchParams;
  const origin = await siteOrigin();
  const every = (await getNotices()).map((n) => ({ ...n, xText: n.xText.replace("https://sworn.example", origin) }));
  // Demonstration notices: only the latest is listed here; every run is on /demo and in /api/notices.
  const latestDemo = every.find((n) => n.demo);
  const all = every.filter((n) => !n.demo || n === latestDemo);
  const olderDemo = every.filter((n) => n.demo).length - (latestDemo ? 1 : 0);
  const match = (n: Notice, k: string) => (k === "withdrawn" ? n.status === "withdrawn" : n.kind === k && n.status !== "withdrawn");
  const list = kind ? all.filter((n) => match(n, kind)) : all;
  const count = (k: string) => (k ? all.filter((n) => match(n, k)).length : all.length);
  return (
    <section className="section" style={{ paddingTop: 40 }}>
      <div className="wrap">
        <h1>Notices</h1>
        <p className="lede" style={{ marginTop: 8 }}>
          The crier files a notice for every claim that differs from the chain, doesn&apos;t add up by the filing&apos;s own numbers, or changed after it was filed. The copy comes from a fixed template, never from the model. A notice is never deleted: when its ruling stops standing, it is withdrawn with the reason, and the withdrawal is sealed too. Newest first.
        </p>
        <nav className="filters" aria-label="Filter notices">
          {KINDS.map((x) => (
            <Link key={x.k} href={x.k ? `/notices?kind=${x.k}` : "/notices"} className="btn small" aria-current={(kind ?? "") === x.k ? "page" : undefined} style={(kind ?? "") === x.k ? { background: "var(--ink)", color: "var(--blueback)", borderColor: "var(--ink)" } : undefined}>
              {x.label} ({count(x.k)})
            </Link>
          ))}
        </nav>
        {olderDemo > 0 && (
          <p className="small soft" style={{ marginBottom: 12 }}>
            Only the latest demonstration notice is listed. The {olderDemo} earlier one{olderDemo === 1 ? "" : "s"}, one per staged breach on devnet, {olderDemo === 1 ? "is" : "are"} on <Link href="/demo">the demonstration page</Link> and in <a href="/api/notices">/api/notices</a>.
          </p>
        )}
        <div style={{ display: "grid", gap: 24 }}>
          {list.length ? list.map((n) => <NoticeCard key={n.id} n={n} />) : <div className="paper paper-pad">No notice of this kind. <Link href="/notices">Show all notices</Link>.</div>}
        </div>

        <div className="grid-2" style={{ marginTop: 56 }}>
          <div>
            <h2>How notices reach people</h2>
            <p style={{ marginTop: 10 }}>
              Every notice is on this page and in <a href="/api/notices">/api/notices</a> as JSON. Each one carries a post of at most 270 characters built from its fields (who, which section, what the chain shows, what is asked), with no tags. A notice about a real issuer is shown for posting only after a hand check and 48 hours&apos; notice to the issuer; until then the post text stays hidden.
            </p>
          </div>
          <div>
            <h2>Delivery speed</h2>
            <p style={{ marginTop: 10 }}>
              Notices about real issuers come from the hourly run. The watcher follows the demonstration lock on devnet, and each demonstration notice shows its measured time from the transaction to the notice and the seal; <Link href="/demo">the demonstration page</Link> keeps the median over every run.
            </p>
            <p className="small">
              <Link href="/about#reply">How an issuer replies</Link>
            </p>
          </div>
        </div>
        <p className="tiny soft" style={{ marginTop: 28 }}>{STANDING_DISCLAIMER}</p>
        <Attribution />
      </div>
    </section>
  );
}

async function siteOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3101";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return process.env.SITE_URL || `${proto}://${host}`;
}

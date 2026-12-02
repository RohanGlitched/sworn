import Link from "next/link";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { NoticeCard } from "@/components/NoticeCard";
import { getNotices } from "@/lib/server/data";
import type { Notice } from "@/lib/core/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Notices", description: "Every claim that differs from the chain, doesn't add up, or changed since filing." };

const KINDS: { k: Notice["kind"] | ""; label: string }[] = [
  { k: "", label: "All" },
  { k: "differs", label: "Differs" },
  { k: "doesnt_add_up", label: "Doesn't add up" },
  { k: "changed", label: "Changed since filing" },
  { k: "breached", label: "Breached" },
];

export default async function NoticesPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind } = await searchParams;
  const origin = await siteOrigin();
  const all = (await getNotices()).map((n) => ({ ...n, xText: n.xText.replace("https://sworn.example", origin) }));
  const list = kind ? all.filter((n) => n.kind === kind) : all;
  const count = (k: string) => (k ? all.filter((n) => n.kind === k).length : all.length);
  return (
    <section className="section" style={{ paddingTop: 40 }}>
      <div className="wrap">
        <h1>Notices</h1>
        <p className="lede" style={{ marginTop: 8 }}>
          The crier files a notice for every claim that differs from the chain, doesn&apos;t add up by the filing&apos;s own numbers, or changed after it was filed. The copy comes from a fixed template, never from the model. Newest first.
        </p>
        <nav className="filters" aria-label="Filter notices">
          {KINDS.map((x) => (
            <Link key={x.k} href={x.k ? `/notices?kind=${x.k}` : "/notices"} className="btn small" aria-current={(kind ?? "") === x.k ? "page" : undefined} style={(kind ?? "") === x.k ? { background: "var(--ink)", color: "var(--blueback)", borderColor: "var(--ink)" } : undefined}>
              {x.label} ({count(x.k)})
            </Link>
          ))}
        </nav>
        <div style={{ display: "grid", gap: 24 }}>
          {list.length ? list.map((n) => <NoticeCard key={n.id} n={n} />) : <div className="paper paper-pad">No notice of this kind. <Link href="/notices">Show all notices</Link>.</div>}
        </div>

        <div className="grid-2" style={{ marginTop: 56 }}>
          <div>
            <h2>How notices reach people</h2>
            <p style={{ marginTop: 10 }}>
              Every notice is on this page and in <a href="/api/notices">/api/notices</a> as JSON. Each one carries a post for X of at most 270 characters, tagged for Coingecko and Superteam, that a person posts by hand after the hand check.
            </p>
            <p className="small soft">Telegram delivery and an RSS feed come with the watcher in the next build.</p>
          </div>
          <div>
            <h2>Delivery speed</h2>
            <p style={{ marginTop: 10 }}>
              These notices came from the first full run, not from the live watcher, so there is no delivery time to report yet. Once the watcher runs, each notice will show the time from the transaction to the ruling to the seal, in milliseconds.
            </p>
            <p className="small">
              <Link href="/about#reply">How an issuer replies</Link>
            </p>
          </div>
        </div>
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

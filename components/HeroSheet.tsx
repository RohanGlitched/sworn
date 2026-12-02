"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Ruling } from "@/lib/core/types";
import type { DocModel } from "@/lib/view/doc";
import { fmtDateLong, fmtTimeUtc } from "@/lib/core/numbers";
import { RuledDoc, type SlotState } from "./RuledDoc";
import { SealBlock, type SealLite } from "./Seal";
import type { ClaimLite } from "./ExhibitPanel";

interface Props {
  doc: DocModel;
  claims: Record<string, ClaimLite>;
  stored: Record<string, Ruling | undefined>;
  letters: Record<string, string>;
  seal: SealLite | null;
  meta: { issuer: string; ticker: string; filedDate: string; framework: string; ttfVersion: string; slug: string; totalClaims: number };
}

const SPACING = 650;

export function HeroSheet({ doc, claims, stored, letters, seal, meta }: Props) {
  const order = doc.order;
  const [rulings, setRulings] = useState<Record<string, Ruling | undefined>>({});
  const [states, setStates] = useState<Record<string, SlotState>>(() => Object.fromEntries(order.map((id) => [id, "pending" as SlotState])));
  const [notNow, setNotNow] = useState<Record<string, string | undefined>>({});
  const [status, setStatus] = useState("Waiting to check the claims below against the chain.");
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [sealed, setSealed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const queue: { id: string; r: Ruling; live: boolean; reason?: string }[] = [];
    let revealed = 0;
    const got = new Set<string>();
    let timer: number | null = null;
    let closed = false;
    let es: EventSource | null = null;

    const land = (item: (typeof queue)[number], instant: boolean) => {
      got.add(item.id);
      setRulings((m) => ({ ...m, [item.id]: item.r }));
      if (!item.live) setNotNow((m) => ({ ...m, [item.id]: item.reason }));
      if (instant) setStates((s) => ({ ...s, [item.id]: "landed" }));
      else {
        setStates((s) => ({ ...s, [item.id]: "landing" }));
        requestAnimationFrame(() => requestAnimationFrame(() => setStates((s) => ({ ...s, [item.id]: "landed" }))));
      }
      revealed++;
      setStatus(revealed < order.length ? `Checked ${revealed} of ${order.length} claims.` : `All ${order.length} claims checked.`);
    };
    const pump = () => {
      if (timer !== null) return;
      const step = () => {
        timer = null;
        const instant = reduce || document.hidden;
        if (instant) {
          while (queue.length) land(queue.shift()!, true);
        } else if (queue.length) {
          land(queue.shift()!, false);
        }
        if (queue.length) timer = window.setTimeout(step, SPACING);
        else if (closed) finish();
      };
      timer = window.setTimeout(step, revealed === 0 ? 200 : SPACING);
    };
    const finish = () => {
      // any claim the stream did not deliver keeps its stored ruling, marked as not checked now
      const missing = order.filter((id) => !got.has(id) && stored[id]);
      if (missing.length) {
        setRulings((m) => {
          const next = { ...m };
          for (const id of missing) next[id] = stored[id];
          return next;
        });
        setNotNow((m) => {
          const next = { ...m };
          for (const id of missing) next[id] = `Not checked now. Showing the ruling from ${fmtTimeUtc(stored[id]!.checkedAt)} UTC.`.replace(" UTC UTC", " UTC");
          return next;
        });
      }
      setStates(() => Object.fromEntries(order.map((id) => [id, "landed" as SlotState])));
      setSealed(true);
    };

    const start = () => {
      if (started.current) return;
      started.current = true;
      setStatus("Checking now: Solana mainnet RPC and the Coingecko API.");
      es = new EventSource("/api/hero");
      es.addEventListener("start", (ev) => {
        try {
          setCheckedAt(JSON.parse((ev as MessageEvent).data).startedAt);
        } catch {}
      });
      es.addEventListener("ruling", (ev) => {
        const d = JSON.parse((ev as MessageEvent).data);
        queue.push({ id: d.claimId, r: d.ruling, live: d.live, reason: d.reason });
        pump();
      });
      es.addEventListener("done", () => {
        closed = true;
        es?.close();
        if (!queue.length && timer === null) finish();
      });
      es.onerror = () => {
        if (closed) return;
        closed = true;
        es?.close();
        setStatus("The live check did not finish. Showing the stored rulings for the rest.");
        if (!queue.length && timer === null) finish();
      };
    };

    // start when 70% of the sheet is visible, or it fills most of a small screen
    const check = () => {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const vis = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
      if (vis >= Math.min(r.height * 0.7, vh * 0.55)) {
        start();
        window.removeEventListener("scroll", check);
      }
    };
    window.addEventListener("scroll", check, { passive: true });
    check();
    return () => {
      window.removeEventListener("scroll", check);
      es?.close();
      if (timer !== null) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const done = sealed;
  const caption = (
    <div className="caption">
      <div className="matter">
        In the matter of the {meta.issuer} token ({meta.ticker})
      </div>
      <div className="lines">
        Token Transparency Filing ({meta.framework} v{meta.ttfVersion}), filed {fmtDateLong(meta.filedDate)}
        <br />
        Six of its {meta.totalClaims} claims, checked live as you watch
      </div>
      <p className="tiny" role="status" aria-live="polite" style={{ margin: "8px 0 0", color: "var(--ink-soft)" }}>
        {done && checkedAt ? `Checked at ${fmtTimeUtc(checkedAt)}. ${status}` : status}
      </p>
    </div>
  );
  const closing = (
    <div style={{ borderTop: "1px solid var(--hair)", paddingTop: 20, marginTop: 8 }}>
      <SealBlock
        seal={seal}
        embossing={done}
        label={seal?.tx ? "The stored register is sealed on Solana devnet" : undefined}
        rulingHashes={order.map((id) => ({ claimId: id, ruling: stored[id] as any })).filter((x) => x.ruling)}
      />
      <p className="tiny soft" style={{ marginTop: 14 }}>
        Live checks are fresh reads, so their hashes differ from the sealed ones. The verify button checks the stored rulings of these claims against the last seal.
      </p>
    </div>
  );
  return (
    <div ref={ref}>
      <RuledDoc
        doc={doc}
        claims={claims}
        rulings={rulings}
        stored={stored}
        letters={letters}
        states={states}
        notNow={notNow}
        slug={meta.slug}
        allowRerun={false}
        caption={caption}
        closing={closing}
        mobileLimit={4}
        compact
        mobileMore={(hidden) =>
          hidden > 0 ? (
            <p className="small" style={{ margin: "4px 0 16px" }}>
              <Link href={`/filings/${meta.slug}`}>
                {hidden} more claim{hidden === 1 ? "" : "s"} checked here. All {meta.totalClaims} are in the full ruling
              </Link>
            </p>
          ) : null
        }
      />
    </div>
  );
}

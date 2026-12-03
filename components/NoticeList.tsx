"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Notice } from "@/lib/core/types";
import { STAMP_WORD } from "@/lib/view/ui";
import { NoticeCard } from "./NoticeCard";

type Key = "under_review" | Notice["kind"] | "withdrawn" | "demo";
const KEYS: { k: Key; word: string; cls: string; label: string }[] = [
  { k: "under_review", word: STAMP_WORD.under_review, cls: "v-under_review", label: "under review" },
  { k: "differs", word: STAMP_WORD.differs, cls: "v-differs", label: "open, differs" },
  { k: "breached", word: STAMP_WORD.breached, cls: "v-breached", label: "open, breached" },
  { k: "doesnt_add_up", word: STAMP_WORD.doesnt_add_up, cls: "v-doesnt_add_up", label: "open, doesn't add up" },
  { k: "changed", word: STAMP_WORD.changed, cls: "v-changed", label: "open, changed since filing" },
  { k: "withdrawn", word: "Withdrawn", cls: "v-changed", label: "withdrawn or cured" },
  { k: "demo", word: "Demonstration", cls: "v-holds", label: "demonstration on devnet" },
];
const open = (n: Notice) => (n.status ?? "open") === "open";
const match = (n: Notice, k: Key) =>
  k === "under_review"
    ? !!n.underReview
    : k === "demo"
      ? !!n.demo
      : k === "withdrawn"
        ? !n.demo && (n.status === "withdrawn" || n.status === "cured")
        : !n.underReview && !n.demo && n.kind === k && open(n);

/** The notices as paper, with the stamps as filters. Only stamps with at least one notice are shown. */
export function NoticeList({ notices }: { notices: Notice[] }) {
  const [on, setOn] = useState<Key | null>(null);
  // an old link (?kind=…) still opens filtered; the page itself stays a cached page
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get("kind") as Key | null;
    if (k && KEYS.some((x) => x.k === k)) setOn(k);
  }, []);
  const pick = (k: Key | null) => {
    setOn(k);
    const u = new URL(window.location.href);
    if (k) u.searchParams.set("kind", k);
    else u.searchParams.delete("kind");
    window.history.replaceState(null, "", u.toString());
  };
  const chips = KEYS.map((x) => ({ ...x, n: notices.filter((n) => match(n, x.k)).length })).filter((x) => x.n > 0);
  const list = useMemo(() => (on ? notices.filter((n) => match(n, on)) : notices), [notices, on]);
  return (
    <>
      <div className="reg-chips" role="group" aria-label="Show notices of one kind">
        <span className="small soft">Show</span>
        {chips.map((x, i) => (
          <button key={x.k} type="button" className={`stamp-chip ${x.cls}`} aria-pressed={on === x.k} onClick={() => pick(on === x.k ? null : x.k)} aria-label={`${x.n} ${x.label}`}>
            <span className={`stamp small ${x.cls}`} style={{ ["--rot" as any]: `${(i % 2 ? 1 : -1) * 1.2}deg` }}>
              {x.word}
            </span>
            <span className="sc-n">{x.n}</span>
          </button>
        ))}
        {on ? (
          <button type="button" className="chip chip-clear" onClick={() => pick(null)}>
            Show all
          </button>
        ) : null}
      </div>
      <p className="small soft reg-count" role="status" aria-live="polite">
        {on ? `${list.length} of ${notices.length} notices.` : `${notices.length} notices.`}
      </p>
      <div className="nt-list">
        {list.length ? (
          list.map((n) => <NoticeCard key={n.id} n={n} />)
        ) : (
          <div className="paper pad">
            No notice of this kind. <Link href="/notices">Show every notice</Link>.
          </div>
        )}
      </div>
    </>
  );
}

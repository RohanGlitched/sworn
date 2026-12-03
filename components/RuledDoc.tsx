"use client";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Ruling } from "@/lib/core/types";
import type { Chunk, DocBlock, DocModel, Seg } from "@/lib/view/doc";
import { ExhibitPanel, type ClaimLite } from "./ExhibitPanel";
import { Stamp } from "./Stamp";
import Link from "next/link";
import { addrGroups, dedupeLink, explorerLabel, rowClause } from "@/lib/view/ui";
import { mergeGroups } from "@/lib/view/merge";

export type SlotState = "pending" | "landing" | "landed";

export interface RuledDocProps {
  doc: DocModel;
  claims: Record<string, ClaimLite>;
  rulings: Record<string, Ruling | undefined>;
  stored?: Record<string, Ruling | undefined>;
  letters: Record<string, string>;
  states?: Record<string, SlotState>;
  notNow?: Record<string, string | undefined>;
  slug: string;
  allowRerun?: boolean;
  caption: ReactNode;
  closing?: ReactNode;
  mobileLimit?: number; // hide claim chunks after this many on small screens
  mobileMore?: (hidden: number) => ReactNode;
  compact?: boolean; // margin shows stamp + headline only
  onRuling?: (r: Ruling) => void;
  cluster?: string;
}

const sectLabel = (c?: ClaimLite) => (c ? `§${c.section}${c.sub ? (c.sub.startsWith("(") ? c.sub : `(${c.sub})`) : ""}` : "");

function Segs({ segs, rulings, hot, setHot, open, states, noInsert }: { segs: Seg[]; rulings: RuledDocProps["rulings"]; hot: string | null; setHot: (id: string | null) => void; open: (id: string) => void; states?: RuledDocProps["states"]; noInsert?: boolean }) {
  return (
    <>
      {segs.map((s, i) => {
        if (!s.claimId) return <Fragment key={i}>{s.text}</Fragment>;
        const r = rulings[s.claimId];
        const st = states?.[s.claimId] ?? "landed";
        const v = r && st !== "pending" ? r.verdict : null;
        return (
          <Fragment key={i}>
            <span
              className={`claim${v ? " r-" + v : ""}${hot === s.claimId ? " is-hot" : ""}`}
              onMouseEnter={() => setHot(s.claimId!)}
              onMouseLeave={() => setHot(null)}
              onClick={() => r && open(s.claimId!)}
            >
              {s.text}
            </span>
            {!noInsert && v === "differs" && r && i === segs.findLastIndex((x) => x.claimId === s.claimId) && <span className="insert">{r.headline}</span>}
          </Fragment>
        );
      })}
    </>
  );
}

function BlockView(props: { b: DocBlock; rulings: RuledDocProps["rulings"]; hot: string | null; setHot: (id: string | null) => void; open: (id: string) => void; states?: RuledDocProps["states"] }) {
  const { b } = props;
  const cls = `block ${b.kind}${b.template ? " template" : ""}`;
  if ((b.kind === "row" || b.kind === "thead") && b.cells) {
    // A table row is a form: the redline never strikes its fields. The ruling marks the fact the row
    // implies ("holds JTO for this role"), and the address alone carries a light link mark.
    const cid = b.cells.flat().find((s) => s.claimId)?.claimId;
    const r = cid ? props.rulings[cid] : undefined;
    const st = cid ? props.states?.[cid] ?? "landed" : "pending";
    const landed = !!(cid && r && st !== "pending");
    const v = landed ? r!.verdict : null;
    const clause = r ? rowClause(r.said) : null;
    const hover = cid ? { onMouseEnter: () => props.setHot(cid), onMouseLeave: () => props.setHot(null), onClick: () => r && props.open(cid) } : {};
    return (
      <div className={`${cls} rec`}>
        {b.cells.map((c, i) => {
          if (c.every((s) => !s.text.trim())) return null;
          const head = b.heads?.[i] ?? "";
          const text = dedupeLink(c.map((s) => s.text).join("").trim());
          const isAddr = /address/i.test(head) && /^[1-9A-HJ-NP-Za-km-z\s]{32,60}$/.test(text);
          // an explorer link is never shown chunked: a label, with the whole URL in href and title
          const url = /^https?:\/\//.test(text) ? text.split(/\s+\(/)[0].replace(/\s+/g, "") : null;
          const groups = isAddr ? addrGroups(text).map((g, k) => (
            <span key={k} className="ag">
              {g}
            </span>
          )) : null;
          return (
            <div key={i} className="kv">
              <span className="k">{head}</span>
              <span className="v">
                {url ? (
                  <a className="xlink" href={url} title={url} target="_blank" rel="noopener noreferrer">
                    {explorerLabel(url)}
                  </a>
                ) : isAddr && cid ? (
                  <span className={`claim addr${v === "holds" ? " r-holds" : ""}${props.hot === cid ? " is-hot" : ""}`} {...hover}>
                    {groups}
                  </span>
                ) : isAddr ? (
                  <span className="addr">{groups}</span>
                ) : (
                  text
                )}
              </span>
            </div>
          );
        })}
        {cid && clause && (
          <div className="kv implied">
            <span className="k">Sworn reads</span>
            <span className="v">
              <span className={`claim${v ? " r-" + v : ""}${props.hot === cid ? " is-hot" : ""}`} {...hover}>
                {clause}
              </span>
              {landed && (v === "differs" || v === "breached") && <span className="insert">{r!.headline}</span>}
            </span>
          </div>
        )}
        {cid && !clause && landed && v === "differs" && (
          <div className="kv">
            <span className="k" />
            <span className="v insert">{r!.headline}</span>
          </div>
        )}
      </div>
    );
  }
  const Tag = b.kind === "h2" || b.kind === "h3" || b.kind === "h4" ? (b.kind === "h2" ? "h2" : b.kind === "h3" ? "h3" : "h4") : "p";
  return (
    <Tag className={cls}>
      <Segs {...props} segs={b.segs} />
    </Tag>
  );
}

function MarginRuling({ id, claim, ruling, letter, state, notNow, hot, setHot, open, compact, also, letters }: { id: string; claim?: ClaimLite; ruling?: Ruling; letter?: string; state: SlotState; notNow?: string; hot: boolean; setHot: (id: string | null) => void; open: (id: string) => void; compact?: boolean; also?: string[]; letters: Record<string, string> }) {
  if (!ruling || state === "pending") {
    return (
      <div className="ruling pending" aria-busy="true">
        <div className="head">
          <span className="sect">{sectLabel(claim)}</span>
          <span className="stamp-slot" />
        </div>
        <span className="skel" style={{ width: "88%" }} />
        <span className="skel" style={{ width: "62%" }} />
        <span className="sr-only">Checking this claim now</span>
      </div>
    );
  }
  if (ruling.verdict === "under_review") {
    // withheld while its notice is under review: the notice number, nothing else
    const n = ruling.withheld?.notice;
    return (
      <div className={`ruling v-under_review landed${hot ? " is-hot" : ""}`} onMouseEnter={() => setHot(id)} onMouseLeave={() => setHot(null)}>
        <div className="head">
          <span className="sect">{sectLabel(claim)}</span>
          <Stamp verdict="under_review" id={id} />
        </div>
        {n ? (
          <Link className="open" href={`/notices/${n}`}>
            Notice {n}
          </Link>
        ) : null}
        <div className="detail tiny">Published after a hand check and 48 hours&apos; notice to the issuer.</div>
      </div>
    );
  }
  const n = also?.length ?? 1;
  const detail = ruling.shows.length > 190 ? ruling.shows.slice(0, 187).replace(/\s+\S*$/, "") + "…" : ruling.shows;
  return (
    <div className={`ruling v-${ruling.verdict}${state === "landed" ? " landed" : " landing"}${hot ? " is-hot" : ""}`} data-ruling={id} onMouseEnter={() => setHot(id)} onMouseLeave={() => setHot(null)}>
      {letter ? (
        <button type="button" tabIndex={-1} aria-hidden="true" className={`extab out t-${ruling.verdict}${hot ? " is-hot" : ""}`} onClick={() => open(id)}>
          {letter}
        </button>
      ) : (
        <span className="leader" aria-hidden="true" />
      )}
      <div className="head">
        <span className="sect">{n > 1 ? `${sectLabel(claim)} and ${n - 1} more` : sectLabel(claim)}</span>
        <Stamp verdict={ruling.verdict} id={id} notNow={!!notNow} />
        {n > 1 ? <span className="times">×{n}</span> : null}
      </div>
      <div className="headline">{ruling.headline}</div>
      {!compact && detail !== ruling.headline && <div className="detail">{detail}</div>}
      {notNow && <div className="detail tiny">{notNow}</div>}
      {n > 1 ? (
        <div className="opens">
          {also!.map((x) =>
            letters[x] ? (
              <button key={x} type="button" className="open" onClick={() => open(x)}>
                Exhibit {letters[x]}
              </button>
            ) : null,
          )}
        </div>
      ) : (
        <button type="button" className="open" onFocus={() => setHot(id)} onBlur={() => setHot(null)} onClick={() => open(id)}>
          {letter ? `Exhibit ${letter}, ${ruling.exhibits.length} call${ruling.exhibits.length === 1 ? "" : "s"}` : "Why it can't be checked"}
        </button>
      )}
    </div>
  );
}

/** Consecutive template blocks (form instructions) fold into one group. */
function groupTemplates(blocks: DocBlock[]): (DocBlock | DocBlock[])[] {
  const out: (DocBlock | DocBlock[])[] = [];
  for (const b of blocks) {
    const last = out[out.length - 1];
    if (b.template && !b.claimIds.length) {
      if (Array.isArray(last)) last.push(b);
      else out.push([b]);
    } else out.push(b);
  }
  return out;
}

export function RuledDoc(p: RuledDocProps) {
  const [hot, setHot] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  // a withheld ruling has no exhibits to open
  const open = useCallback((id: string) => {
    if (p.rulings[id]?.verdict !== "under_review") setOpenId(id);
  }, [p.rulings]);
  const merged = mergeGroups(p.doc.order, p.rulings, p.claims);
  const close = useCallback(() => setOpenId(null), []);
  const chunks = p.doc.chunks;

  // explicit grid rows so a claim's margin can also span the quiet chunk after it
  let row = 2; // row 1 is the caption
  // on small screens, everything after the Nth claim chunk folds into "more claims"
  let cutAfter = Infinity;
  if (p.mobileLimit) {
    let n = 0;
    chunks.forEach((c, i) => {
      if (c.claimIds.length && ++n === p.mobileLimit) cutAfter = i;
    });
  }
  const placed = chunks.map((c, i) => {
    const r = row++;
    const span = c.claimIds.length && chunks[i + 1] && !chunks[i + 1].claimIds.length ? 2 : 1;
    return { c, r, span, hideMobile: i > cutAfter };
  });
  const lastRow = row;
  const hiddenClaims = placed.filter((x) => x.hideMobile).reduce((s, x) => s + x.c.claimIds.length, 0);

  const openClaim = openId ? p.claims[openId] : null;
  const openRuling = openId ? p.rulings[openId] : undefined;

  // Desktop: margin rulings never push the text. Each margin box hangs from its claim's row
  // (height 0 in the grid) and slides down only as far as it must to clear the one above it.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let raf = 0;
    const lay = () => {
      raf = 0;
      const wide = window.matchMedia("(min-width: 1021px)").matches;
      const margs = Array.from(el.querySelectorAll<HTMLElement>(":scope > .marg"));
      let bottom = -Infinity;
      const top0 = el.getBoundingClientRect().top;
      for (const m of margs) {
        m.style.transform = "";
        if (!wide || getComputedStyle(m).display === "none") continue;
        const t = m.getBoundingClientRect().top - top0;
        const h = m.scrollHeight;
        const shift = Math.max(0, bottom + 14 - t);
        if (shift) m.style.transform = `translateY(${Math.round(shift)}px)`;
        bottom = t + shift + h;
      }
      const need = wide ? Math.max(0, bottom - el.offsetHeight + 24) : 0;
      el.style.paddingBottom = need ? `${Math.round(need)}px` : "";
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(lay);
    };
    const ro = new ResizeObserver(kick);
    ro.observe(el);
    el.querySelectorAll(":scope > .marg").forEach((m) => ro.observe(m));
    kick();
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [chunks]);

  return (
    <div className="ruled typed-doc" ref={root}>
      <div className="bg-carbon" aria-hidden="true" />
      <div className="bg" aria-hidden="true" />
      <div className="text first" style={{ ["--r" as any]: 1 }}>
        {p.caption}
      </div>
      {placed.map(({ c, r, span, hideMobile }) => (
        <ChunkView key={c.key} c={c} r={r} span={span} hideMobile={hideMobile} p={p} hot={hot} setHot={setHot} open={open} merged={merged} />
      ))}
      {p.mobileMore && (
        <div className="text mobile-only" style={{ ["--r" as any]: lastRow }}>
          {p.mobileMore(hiddenClaims)}
        </div>
      )}
      <div className="text last" style={{ ["--r" as any]: lastRow + 1 }}>
        {p.closing}
      </div>
      {openClaim && openRuling && (
        <ExhibitPanel
          claim={openClaim}
          ruling={openRuling}
          letter={p.letters[openId!]}
          slug={p.slug}
          allowRerun={p.allowRerun}
          onClose={close}
          onRuling={p.onRuling}
          stored={p.stored?.[openId!]}
          cluster={p.cluster}
        />
      )}
    </div>
  );
}

function ChunkView({ c, r, span, hideMobile, p, hot, setHot, open, merged }: { c: Chunk; r: number; span: number; hideMobile: boolean; p: RuledDocProps; hot: string | null; setHot: (id: string | null) => void; open: (id: string) => void; merged: ReturnType<typeof mergeGroups> }) {
  const body = (
    <>
      {c.elided && (
        <p className="block template elision">Part of the filing is left out here.</p>
      )}
      {groupTemplates(c.blocks).map((g) =>
        Array.isArray(g) ? (
          <details key={g[0].id} className="tmpl">
            <summary>Instructions from the filing form</summary>
            {g.map((b) => (
              <BlockView key={b.id} b={b} rulings={p.rulings} hot={hot} setHot={setHot} open={open} states={p.states} />
            ))}
          </details>
        ) : (
          <BlockView key={g.id} b={g} rulings={p.rulings} hot={hot} setHot={setHot} open={open} states={p.states} />
        ),
      )}
    </>
  );
  // the exhibit tab now hangs from its own ruling in the margin (MarginRuling), pinned to its top
  const margIds = c.claimIds.filter((id) => !merged.follower.has(id));
  return (
    <>
      <div className={`text${hideMobile ? " mobile-hide" : ""}`} style={{ ["--r" as any]: r }}>
        {c.claimIds.map((id) => (
          <span key={id} id={id} className="anchor" />
        ))}
        {c.collapsed ? (
          <details className="collapsed">
            <summary>
              <span className="block h3" style={{ display: "inline" }}>
                {c.collapsed.title}
              </span>
              <span className="tiny soft"> No checkable claim. Show the text</span>
            </summary>
            {body}
          </details>
        ) : (
          body
        )}
      </div>
      {margIds.length > 0 && (
        <div className={`marg${hideMobile ? " mobile-hide" : ""}`} style={{ ["--r" as any]: r, ["--span" as any]: span }}>
          {margIds.map((id) => (
            <MarginRuling key={id} id={id} claim={p.claims[id]} ruling={p.rulings[id]} letter={p.letters[id]} state={p.states?.[id] ?? "landed"} notNow={p.notNow?.[id]} hot={hot === id || !!merged.lead[id]?.includes(hot ?? "")} setHot={setHot} open={open} compact={p.compact} also={merged.lead[id]} letters={p.letters} />
          ))}
        </div>
      )}
    </>
  );
}

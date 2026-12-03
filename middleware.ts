import { NextResponse, type NextRequest } from "next/server";

// Notices under review and withdrawn notices stay crawlable (no robots.txt Disallow) but carry
// X-Robots-Tag: noindex, so search engines see the page and drop it. Runs only on /notices/<id>.
// The list comes from the cached /api/notices (s-maxage 60) and is kept here for a minute.
let hidden: { at: number; ids: Set<string> } | null = null;

async function hiddenIds(origin: string): Promise<Set<string>> {
  if (hidden && Date.now() - hidden.at < 60_000) return hidden.ids;
  const r = await fetch(`${origin}/api/notices`);
  const j = (await r.json()) as { notices: { id: string; status?: string; underReview?: boolean }[] };
  const ids = new Set(j.notices.filter((n) => n.status === "under_review" || n.underReview || n.status === "withdrawn").map((n) => n.id));
  hidden = { at: Date.now(), ids };
  return ids;
}

export async function middleware(req: NextRequest) {
  const res = NextResponse.next();
  const id = req.nextUrl.pathname.split("/")[2];
  try {
    if (id && (await hiddenIds(req.nextUrl.origin)).has(decodeURIComponent(id))) res.headers.set("X-Robots-Tag", "noindex");
  } catch {
    // the header is a courtesy to crawlers; the page's own robots meta says the same
  }
  return res;
}

export const config = { matcher: "/notices/:id" };

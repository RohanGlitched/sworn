import type { MetadataRoute } from "next";
import { getNotices } from "@/lib/server/data";

export const dynamic = "force-dynamic";

/** Crawlers: the pages, not the API; and no notice or filing that is still under review. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const review = (await getNotices().catch(() => [])).filter((n) => n.underReview);
  const disallow = ["/api/", ...review.map((n) => `/notices/${n.id}`), ...[...new Set(review.map((n) => n.slug))].map((s) => `/filings/${s}`)];
  return { rules: [{ userAgent: "*", allow: "/", disallow }] };
}

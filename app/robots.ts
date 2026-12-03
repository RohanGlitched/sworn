import type { MetadataRoute } from "next";

/** Crawlers: every page, not the API. Notices under review or withdrawn carry X-Robots-Tag: noindex instead of a Disallow, so crawlers can see it. */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }] };
}

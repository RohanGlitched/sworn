import { getNotices } from "@/lib/server/data";
import { apiView } from "@/lib/core/notices";

export const dynamic = "force-dynamic";

/** Every notice; one under review is listed by number, filing and status only. */
export async function GET() {
  const n = await getNotices();
  return Response.json({ notices: n.map(apiView) }, { headers: { "cache-control": "public, max-age=60" } });
}

import { getNotices } from "@/lib/server/data";

export const dynamic = "force-dynamic";

export async function GET() {
  const n = await getNotices();
  return Response.json({ notices: n }, { headers: { "cache-control": "public, max-age=60" } });
}

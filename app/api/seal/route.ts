import { getSeal, getSealById } from "@/lib/server/data";

// Read on every request: a cached copy of the latest seal could lag the filing pages and the rulings API by a re-seal,
// and a ruling would then fail to verify against a seal older than it. ?id=S-… returns that seal (the one a ruling cites).
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (id !== null && !/^S-\d{1,9}(?:-\d{1,3})?$/.test(id)) return Response.json({ error: "A seal id looks like S-499006-3." }, { status: 400 });
  const s = id ? await getSealById(id) : await getSeal();
  if (!s) return Response.json({ error: id ? `No seal ${id}.` : "Not sealed yet." }, { status: 404 });
  return Response.json(s, { headers: { "cache-control": "no-store" } });
}

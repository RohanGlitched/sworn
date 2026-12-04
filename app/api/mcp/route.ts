import { checkToken, getRuling, getSealView, listNotices } from "@/lib/server/agentapi";

// Sworn's MCP server: Streamable HTTP (2025-06-18), stateless, JSON replies, read-only tools.
// Nothing here writes, signs or calls Coingecko; it reads the same gated files as the website.
export const dynamic = "force-dynamic";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, GET, OPTIONS",
  "access-control-allow-headers": "content-type, accept, mcp-protocol-version, mcp-session-id",
};
const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const TOOLS = [
  { name: "check_token", description: "Sworn's register status for a Solana token mint: is there a filing, how its rulings split (holds, differs, breached, changed, can't check, under review), open notices and the last sealed root. Call before swapping a token. Not investment advice.", inputSchema: { type: "object", properties: { mint: { type: "string", description: "Solana mint address (base58)" } }, required: ["mint"] }, annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: "get_ruling", description: "One ruling by claim id (for example metaplex-1c5875): the verdict, what the filing said, what the chain or Coingecko showed, each exhibit with its hash, and the Merkle proof into the latest seal.", inputSchema: { type: "object", properties: { claim_id: { type: "string", description: "Claim id such as streamflow-202b50" } }, required: ["claim_id"] }, annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: "list_notices", description: "Public notices (filed, withdrawn, cured), newest first. A notice still under review lists only its number, filing and status. Filter by mint, slug or status.", inputSchema: { type: "object", properties: { mint: { type: "string" }, slug: { type: "string" }, status: { type: "string", enum: ["open", "withdrawn", "cured", "under_review"] } } }, annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: "get_seal", description: "The latest seal: Merkle root over every ruling, the memo text, the Solana transaction. With claim_id, also that ruling's inclusion proof.", inputSchema: { type: "object", properties: { claim_id: { type: "string" } } }, annotations: { readOnlyHint: true, openWorldHint: false } },
];

const text = (o: unknown, isError = false) => ({ content: [{ type: "text", text: JSON.stringify(o, null, 2) }], structuredContent: isError ? undefined : o, isError });

async function callTool(name: string, a: Record<string, any>) {
  if (name === "check_token") {
    const r = await checkToken(String(a.mint ?? ""));
    return r.ok ? text(r.body) : text({ error: r.error }, true);
  }
  if (name === "get_ruling") {
    const r = await getRuling(String(a.claim_id ?? ""));
    return r ? text(r) : text({ error: "No ruling with that claim id." }, true);
  }
  if (name === "list_notices") return text({ notices: await listNotices({ mint: a.mint, slug: a.slug, status: a.status }) });
  if (name === "get_seal") {
    const s = await getSealView(a.claim_id ? String(a.claim_id) : undefined);
    return s ? text(s) : text({ error: "Not sealed yet." }, true);
  }
  return null;
}

async function handle(msg: any): Promise<any | null> {
  const id = msg?.id;
  const err = (code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return err(-32600, "Invalid request");
  if (id === undefined) return null; // a notification
  switch (msg.method) {
    case "initialize": {
      const want = msg.params?.protocolVersion;
      return { jsonrpc: "2.0", id, result: { protocolVersion: VERSIONS.includes(want) ? want : VERSIONS[0], capabilities: { tools: { listChanged: false } }, serverInfo: { name: "sworn", title: "Sworn token filing register", version: "1.0.0" }, instructions: "Read-only. Sworn checks what Solana token issuers swore in their Blockworks filings against the chain and Coingecko. Call check_token with a mint before a swap." } };
    }
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
    case "tools/call": {
      try {
        const out = await callTool(String(msg.params?.name), msg.params?.arguments ?? {});
        return out ? { jsonrpc: "2.0", id, result: out } : err(-32602, "Unknown tool: " + msg.params?.name);
      } catch (e) {
        return { jsonrpc: "2.0", id, result: text({ error: "Tool failed: " + (e as Error).message.slice(0, 200) }, true) };
      }
    }
    default:
      return err(-32601, "Method not found: " + msg.method);
  }
}

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400, headers: CORS });
  }
  const batch = Array.isArray(body);
  const replies = (await Promise.all((batch ? body : [body]).map(handle))).filter((x) => x !== null);
  if (!replies.length) return new Response(null, { status: 202, headers: CORS });
  return Response.json(batch ? replies : replies[0], { headers: CORS });
}

export async function GET() {
  return new Response("Sworn MCP server. POST JSON-RPC here (Streamable HTTP, stateless).", { status: 405, headers: { ...CORS, allow: "POST, OPTIONS" } });
}
export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

import { actionHeaders, actionOptions } from "@/lib/actions";

// Solana Actions discovery: a notice link posted anywhere unfurls as a Blink where the issuer can reply.
export const dynamic = "force-static";
export const OPTIONS = actionOptions;

export async function GET() {
  return new Response(
    JSON.stringify({ rules: [{ pathPattern: "/notices/*", apiPath: "/api/actions/reply/*" }, { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" }] }),
    { headers: actionHeaders({ "Content-Type": "application/json", "Cache-Control": "public, max-age=300" }) },
  );
}

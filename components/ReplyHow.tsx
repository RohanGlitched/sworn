import { ISSUER_REPLY_LABEL, contactEmail, issuerReplyUrl } from "@/lib/core/notices";

// One notice policy everywhere: replies are free, by GitHub issue (or email when one is set),
// and are published next to the notice they answer. Client components pass `mail` from the server.
export function ReplyHow({ lead = "A reply is free.", mail }: { lead?: string; mail?: string | null }) {
  const m = mail === undefined ? contactEmail() : mail;
  return (
    <>
      {lead} Reply through the public form: <a href={issuerReplyUrl()}>{ISSUER_REPLY_LABEL}</a>
      {m ? (
        <>
          {" "}or to <a href={`mailto:${m}`}>{m}</a>
        </>
      ) : null}
      . The reply is published next to the notice it answers, and any correction is logged in public.
    </>
  );
}

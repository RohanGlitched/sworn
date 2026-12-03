import { CONTACT_URL, contactEmail } from "@/lib/core/notices";

// One notice policy everywhere: replies are free, by GitHub issue (or email when one is set),
// and are published next to the notice they answer.
export function ReplyHow({ lead = "A reply is free." }: { lead?: string }) {
  const mail = contactEmail();
  return (
    <>
      {lead} Write on <a href={CONTACT_URL}>the project&apos;s GitHub issues</a>
      {mail ? (
        <>
          {" "}or to <a href={`mailto:${mail}`}>{mail}</a>
        </>
      ) : null}
      . The reply is published next to the notice it answers, and any correction is logged in public.
    </>
  );
}

// Dated wallet commitments the filing makes in its own words, read by rule (no model call):
// "We expect this wallet to be empty by July 2025." A statement is tied to the declared role named
// in the same sentence, or in one of the two sentences before it.

export interface DatedCommitment {
  role: string;
  kind: "empty";
  by: string; // YYYY-MM-DD, the last day of the stated period
  sentence: string;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const pad = (n: number) => String(n).padStart(2, "0");

/** "July 2025" → 2025-07-31; "July 15, 2025" → 2025-07-15; "Q3 2025" → 2025-09-30; "end of 2025" → 2025-12-31. */
export function periodEnd(s: string): string | null {
  const t = s.trim().toLowerCase();
  let m = t.match(/^([a-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m && MONTHS.includes(m[1])) return `${m[3]}-${pad(MONTHS.indexOf(m[1]) + 1)}-${pad(Number(m[2]))}`;
  m = t.match(/^(\d{1,2})\s+([a-z]+),?\s+(\d{4})$/);
  if (m && MONTHS.includes(m[2])) return `${m[3]}-${pad(MONTHS.indexOf(m[2]) + 1)}-${pad(Number(m[1]))}`;
  m = t.match(/^([a-z]+)\s+(\d{4})$/);
  if (m && MONTHS.includes(m[1])) {
    const mo = MONTHS.indexOf(m[1]) + 1;
    return `${m[2]}-${pad(mo)}-${pad(lastDay(Number(m[2]), mo))}`;
  }
  m = t.match(/^q([1-4])\s+(\d{4})$/);
  if (m) {
    const mo = Number(m[1]) * 3;
    return `${m[2]}-${pad(mo)}-${pad(lastDay(Number(m[2]), mo))}`;
  }
  m = t.match(/^(?:the )?end of (\d{4})$/) ?? t.match(/^(\d{4})$/);
  if (m) return `${m[1]}-12-31`;
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return t;
  return null;
}

const DATE = /((?:q[1-4]\s+\d{4})|(?:(?:the )?end of \d{4})|(?:[a-z]+\s+\d{1,2},?\s+\d{4})|(?:\d{1,2}\s+[a-z]+,?\s+\d{4})|(?:[a-z]+\s+\d{4})|(?:\d{4}-\d{2}-\d{2}))/.source;
const EMPTY = new RegExp(/\b(?:expect|expected|will|should|plan(?:s|ned)? to|intend(?:s|ed)? to|is to)\b[^.]{0,60}?\b(?:be )?(?:empty|emptied|depleted|fully distributed|distributed in full|drawn down)\b[^.]{0,20}?\b(?:by|before|no later than)\s+/.source + DATE, "i");

/** Every dated "empty by" commitment in the filing text, tied to one of `roles`. */
export function datedCommitments(text: string, roles: string[]): DatedCommitment[] {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const byLen = [...new Set(roles.filter(Boolean))].sort((a, b) => b.length - a.length);
  // the role named last in the sentence (the subject nearest the commitment), the longest on a tie
  const roleIn = (s: string) => {
    let best: string | null = null;
    let at = -1;
    for (const r of byLen) {
      const i = s.toLowerCase().lastIndexOf(r.toLowerCase());
      if (i > at) {
        at = i;
        best = r;
      }
    }
    return best;
  };
  const out: DatedCommitment[] = [];
  sentences.forEach((s, i) => {
    const m = s.match(EMPTY);
    if (!m) return;
    const by = periodEnd(m[1]);
    if (!by) return;
    const role = roleIn(s) ?? (/\b(this|that|the) (wallet|multisig|address|account)\b|\bit\b/i.test(s) ? roleIn(sentences[i - 1] ?? "") ?? roleIn(sentences[i - 2] ?? "") : null);
    if (role) out.push({ role, kind: "empty", by, sentence: s });
  });
  return out;
}

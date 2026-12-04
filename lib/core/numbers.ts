// Number and date reading for the guard. Handles grouping, broken grouping,
// suffixes (K, M, B, mm, million, billion, trillion), percent words, and leading dots.

const SCALE: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  mm: 1e6,
  mn: 1e6,
  million: 1e6,
  millions: 1e6,
  b: 1e9,
  bn: 1e9,
  billion: 1e9,
  billions: 1e9,
  t: 1e12,
  tn: 1e12,
  trillion: 1e12,
};

const WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  eighteen: 18,
  twenty: 20,
  "twenty-four": 24,
  thirty: 30,
  "thirty-six": 36,
  forty: 40,
  "forty-eight": 48,
  fifty: 50,
  sixty: 60,
  hundred: 100,
  half: 0.5,
};

/** Every number a reader could take from the text, including scaled readings. */
export function numbersIn(text: string): number[] {
  const out: number[] = [];
  const t = text.replace(/ /g, " ");
  const re = /(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(%|percent|trillion|billion|billions|million|millions|thousand|mm|mn|bn|tn|[kmbt])?(?![a-z])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const raw = m[1];
    const suffix = (m[2] || "").toLowerCase();
    const plain = raw.replace(/,/g, "");
    const base = Number(plain);
    if (!Number.isFinite(base)) continue;
    out.push(base);
    if (suffix && SCALE[suffix]) out.push(base * SCALE[suffix]);
    // broken grouping such as "1,400,000,00" next to "(1.4B)": also read the digits as written
    const groups = raw.split(",");
    if (groups.length > 1 && groups.slice(1).some((g) => g.replace(/\..*/, "").length !== 3)) out.push(Number(groups.join("")));
  }
  for (const [w, v] of Object.entries(WORDS)) {
    if (new RegExp("\\b" + w + "\\b", "i").test(t)) out.push(v);
  }
  // "1 billion" style handled above; "a billion" / "one billion"
  const wordScale = /\b(one|two|three|four|five|a)\s+(billion|million|trillion)\b/gi;
  while ((m = wordScale.exec(t))) {
    const n = m[1].toLowerCase() === "a" ? 1 : WORDS[m[1].toLowerCase()];
    out.push(n * SCALE[m[2].toLowerCase()]);
  }
  return out;
}

/** Does `value` appear in the text (to 0.01% or to the stated rounding)? */
export function numberInText(value: number, text: string): boolean {
  if (!Number.isFinite(value)) return false;
  const cands = numbersIn(text);
  return cands.some((c) => {
    if (c === value) return true;
    const tol = Math.max(1e-9, Math.abs(value) * 1e-4);
    if (Math.abs(c - value) <= tol) return true;
    // percent written as fraction or vice versa (".20%" vs 0.2, "20%" vs 0.2)
    if (Math.abs(c / 100 - value) <= Math.abs(value) * 1e-4 + 1e-12) return true;
    if (Math.abs(c * 100 - value) <= Math.abs(value) * 1e-4 + 1e-12) return true;
    return false;
  });
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** Is the ISO date (YYYY-MM-DD or YYYY-MM) stated in the text? Year must appear; month (name, number or quarter) if the text has one. */
export function dateInText(iso: string, text: string): boolean {
  const m = iso.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
  if (!m) return false;
  const [, y, mo, d] = m;
  const t = text.toLowerCase();
  if (t.includes(iso.toLowerCase())) return true;
  if (!t.includes(y)) return false;
  if (!mo) return true;
  const month = Number(mo);
  const name = MONTHS[month - 1];
  if (t.includes(name) || t.includes(name.slice(0, 3) + " ") || t.includes(name.slice(0, 3) + ".")) return true;
  if (new RegExp("\\b" + y + "[-/.]" + mo + "\\b").test(t) || new RegExp("\\b" + mo + "[-/.]" + y + "\\b").test(t)) return true;
  const q = Math.ceil(month / 3);
  if (new RegExp("\\bq" + q + "\\b").test(t)) return true;
  if (d && new RegExp("\\b" + Number(d) + "[-/.]" + Number(mo) + "[-/.]" + y).test(t)) return true;
  // "end of 2025" style statements only name the year
  if (!MONTHS.some((n) => t.includes(n)) && !/\bq[1-4]\b/.test(t) && !/\d{4}-\d{2}/.test(t)) return true;
  return false;
}

/** "wallet" or "wallets" for a count: plural(1, "wallet") is "wallet", plural(2, "wallet") is "wallets". */
export function plural(n: number | null | undefined, one: string, many = one + "s"): string {
  return n === 1 ? one : many;
}
/** A count and its noun: nOf(1, "claim") is "1 claim", nOf(3, "claim") is "3 claims". The number is printed as given. */
export function nOf(n: number | null | undefined, one: string, many = one + "s"): string {
  return `${n} ${plural(n, one, many)}`;
}

export function fmt(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const d = abs >= 1000 ? Math.min(digits, 2) : abs >= 1 ? digits : 6;
  return n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 });
}

export function fmtInt(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return Math.round(n).toLocaleString("en-US");
}

export function fmtCompact(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  if (a >= 1e12) return (n / 1e12).toFixed(2).replace(/\.?0+$/, "") + "T";
  if (a >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, "") + "B";
  if (a >= 1e6) return (n / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M";
  if (a >= 1e3) return (n / 1e3).toFixed(1).replace(/\.?0+$/, "") + "K";
  return fmt(n);
}

export function fmtUsd(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  if (a >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (a >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (a >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  return "$" + n.toFixed(2);
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "17 Dec 2025" */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? iso + "T00:00:00Z" : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
const MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function fmtDateLong(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? iso + "T00:00:00Z" : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getUTCDate()} ${MONTH_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
/** "14:22:07 UTC" */
export function fmtTimeUtc(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toISOString().slice(11, 19) + " UTC";
}
export function fmtDateTimeUtc(iso: string | null | undefined): string {
  if (!iso) return "—";
  return fmtDate(iso) + ", " + fmtTimeUtc(iso);
}

export function monthsBetween(aIso: string, bIso: string): number {
  const a = new Date(aIso.length === 10 ? aIso + "T00:00:00Z" : aIso).getTime();
  const b = new Date(bIso.length === 10 ? bIso + "T00:00:00Z" : bIso).getTime();
  return (b - a) / (1000 * 3600 * 24 * 30.436875);
}

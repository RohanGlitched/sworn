// A 5x7 dot-matrix readout, drawn as SVG dots. Only digits and a few signs are needed.
const G: Record<string, string> = {
  "0": "01110100011001110101110011000101110",
  "1": "00100011000010000100001000010001110",
  "2": "01110100010000100010001000100011111",
  "3": "11111000100010000010000011000101110",
  "4": "00010001100101010010111110001000010",
  "5": "11111100001111000001000011000101110",
  "6": "00110010001000011110100011000101110",
  "7": "11111000010001000100010000100001000",
  "8": "01110100011000101110100011000101110",
  "9": "01110100011000101111000010001001100",
  S: "01111100001000001110000010000111110",
  "/": "00000000010001000100010001000000000",
  ".": "00000000000000000000000000110001100",
  ":": "00000011000110000000011000110000000",
  "-": "00000000000000011111000000000000000",
  " ": "00000000000000000000000000000000000",
};
const NARROW = new Set([".", ":", " "]);

function cols(ch: string): number[][] {
  const g = G[ch] ?? G[" "];
  const rows = Array.from({ length: 7 }, (_, r) => g.slice(r * 5, r * 5 + 5));
  let c0 = 0;
  let c1 = 4;
  if (NARROW.has(ch)) {
    if (ch === " ") return [Array(7).fill(0), Array(7).fill(0)];
    const lit = [0, 1, 2, 3, 4].filter((c) => rows.some((r) => r[c] === "1"));
    c0 = Math.min(...lit);
    c1 = Math.max(...lit);
  }
  const out: number[][] = [];
  for (let c = c0; c <= c1; c++) out.push(rows.map((r) => (r[c] === "1" ? 1 : 0)));
  return out;
}

export function Dots({ text, pad = 0, className }: { text: string; pad?: number; className?: string }) {
  let t = String(text).toUpperCase();
  if (pad && t.length < pad) t = " ".repeat(pad - t.length) + t;
  const all: number[][] = [];
  [...t].forEach((ch, i) => {
    if (i) all.push(Array(7).fill(0));
    all.push(...cols(ch));
  });
  const W = all.length;
  return (
    <svg className={`dots ${className ?? ""}`} viewBox={`0 0 ${W} 7`} preserveAspectRatio="xMinYMid meet" aria-hidden="true">
      {all.map((c, x) => c.map((on, y) => <circle key={`${x}-${y}`} cx={x + 0.5} cy={y + 0.5} r={0.39} className={on ? "on" : undefined} />))}
    </svg>
  );
}

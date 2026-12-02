/** The wordmark glyph: a small notarial seal with a scalloped rim. */
export function Wordmark({ size = 26 }: { size?: number }) {
  const pts: string[] = [];
  const n = 24;
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n;
    const r = i % 2 ? 11 : 12.6;
    pts.push(`${(13 + r * Math.cos(a)).toFixed(2)},${(13 + r * Math.sin(a)).toFixed(2)}`);
  }
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true">
      <polygon points={pts.join(" ")} fill="var(--signature)" />
      <circle cx="13" cy="13" r="7.6" fill="none" stroke="var(--on-signature)" strokeWidth="1.1" />
      <path d="M9.4 13.2l2.4 2.4 4.8-5.2" fill="none" stroke="var(--on-signature)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

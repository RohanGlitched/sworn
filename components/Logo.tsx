/** The mark: a crimped blind seal with an S pressed into it. No checkmark. */
export function Logo({ size = 28 }: { size?: number }) {
  const pts: string[] = [];
  const n = 30;
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n;
    const r = i % 2 ? 12.2 : 13.4;
    pts.push(`${(14 + r * Math.cos(a)).toFixed(2)},${(14 + r * Math.sin(a)).toFixed(2)}`);
  }
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" className="logo">
      <polygon points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <circle cx="14" cy="14" r="9" fill="none" stroke="currentColor" strokeWidth="0.9" opacity="0.6" />
      <text x="14" y="18.6" textAnchor="middle" fontFamily="var(--f-serif)" fontWeight="600" fontSize="13.5" fill="currentColor">
        S
      </text>
    </svg>
  );
}

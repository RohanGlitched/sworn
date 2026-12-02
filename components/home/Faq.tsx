/** Questions as native disclosure rows: keyboard and screen-reader friendly with no script. */
export function Faq({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="faq">
      {items.map((x, i) => (
        <details key={x.q} className="faq-row" open={i === 0}>
          <summary>
            <span>{x.q}</span>
            <i aria-hidden="true" />
          </summary>
          <p className="soft">{x.a}</p>
        </details>
      ))}
    </div>
  );
}

/** Questions and answers set as a transcript: every answer on the record, nothing to click open. */
export function Transcript({ items }: { items: { q: string; a: string }[] }) {
  return (
    <ol className="transcript paper">
      {items.map((x) => (
        <li key={x.q} className="tr-item">
          <p className="tr-q">
            <span className="tr-k" aria-hidden="true">
              Q.
            </span>
            <span>{x.q}</span>
          </p>
          <p className="tr-a">
            <span className="tr-k" aria-hidden="true">
              A.
            </span>
            <span>{x.a}</span>
          </p>
        </li>
      ))}
    </ol>
  );
}

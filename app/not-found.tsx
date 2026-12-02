import Link from "next/link";

export default function NotFound() {
  return (
    <section className="section" style={{ paddingTop: 48 }}>
      <div className="wrap">
        <div className="paper paper-pad" style={{ maxWidth: 720 }}>
          <h1>Not in the register</h1>
          <p style={{ marginTop: 10 }}>There is no filing, notice or page at this address. The register lists every filing Sworn has ruled.</p>
          <div className="actions">
            <Link href="/register" className="btn primary">Open the register</Link>
            <Link href="/" className="btn">Home</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

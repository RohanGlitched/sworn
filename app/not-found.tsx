import Link from "next/link";

export default function NotFound() {
  return (
    <section className="page-top nf">
      <div className="wrap">
        <div className="paper pad nf-sheet">
          <p className="nf-stamp stamp v-changed big" style={{ ["--rot" as string]: "-4deg" }}>
            Not on file
          </p>
          <h1>Nothing is filed at this address</h1>
          <p className="soft">There is no filing, notice or page here. It may have moved, or the link may be mistyped. The register lists every filing Sworn has ruled.</p>
          <div className="actions" style={{ marginTop: 22 }}>
            <Link href="/register" className="btn btn-paper">
              Open the register
            </Link>
            <Link href="/notices" className="btn">
              Read the notices
            </Link>
            <Link href="/" className="btn">
              Go to the home page
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

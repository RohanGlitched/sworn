import Link from "next/link";
import { I } from "@/components/ui/Icons";
import { PaletteHint } from "@/components/pages/PaletteHint";

export default function NotFound() {
  return (
    <section className="nf">
      <div className="wrap nf-in">
        <span className="nf-code">404</span>
        <h1 className="h-page">This page isn&apos;t on the register</h1>
        <p className="lede">There is no filing, notice or page at this address. It may have moved, or the link may be mistyped. The register lists every filing Sworn has ruled.</p>
        <PaletteHint />
        <div className="nf-links">
          <Link className="btn btn-primary" href="/register">
            Open the register
          </Link>
          <Link className="btn btn-ghost" href="/notices">
            Read the notices
          </Link>
          <Link className="btn btn-ghost" href="/">
            <I name="arrow" />
            Home
          </Link>
        </div>
      </div>
    </section>
  );
}

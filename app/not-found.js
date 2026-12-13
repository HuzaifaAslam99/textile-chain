import Link from "next/link";
export default function NotFound() {
  return <div className="page narrow"><section className="panel"><h1>Page not found</h1><p className="muted">No batch, actor or page exists at this address. Check the ID and try again.</p><Link href="/" className="btn">Go to your dashboard</Link></section></div>;
}

"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import LogoutButton from "./LogoutButton";

const STATUS = { verified: "Verified", pending: "Pending review", rejected: "Rejected", unverified: "Not verified" };

// Left navigation for signed-in pages. The current page is marked with
// aria-current, which the styles use for the highlight.
export default function Sidebar({ session, roleName, verified }) {
  const path = usePathname();
  const links = [
    { href: `/dashboard/${session.role}`, label: "Dashboard" },
    ...(session.role === "admin" ? [] : [{ href: `/actors/${session.actorId}`, label: "Reliability score" }]),
    { href: "/batches", label: "All batches" },
    ...(session.role === "admin" ? [{ href: "/admin/settings", label: "Rules and thresholds" }] : [{ href: "/account", label: "Account verification" }]),
    { href: "/verify", label: "Verify a certificate" },
  ];
  return (
    <aside className="sidebar">
      <Link href="/" className="side-brand">Textile Chain</Link>
      <nav aria-label="Main" className="side-nav">
        {links.map((l) => {
          const on = path === l.href || (l.href !== "/" && path.startsWith(l.href + "/")) || (l.href === "/batches" && path.startsWith("/batches"));
          return <Link key={l.href} href={l.href} aria-current={on ? "page" : undefined}>{l.label}</Link>;
        })}
      </nav>
      <div className="side-foot">
        <div className="side-who">
          <div className="side-name">{session.name}</div>
          <div className="side-role">{roleName}</div>
          <div className="side-id"><span className="mono">{session.actorId}</span>{session.role !== "admin" && verified !== null && <span className={verified === "verified" ? "side-ok" : verified === "rejected" ? "side-bad" : "side-wait"}>{STATUS[verified]}</span>}</div>
        </div>
        <LogoutButton />
      </div>
    </aside>
  );
}

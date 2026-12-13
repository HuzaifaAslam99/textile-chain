import Link from "next/link";
import { ROLE_NAMES } from "@/lib/stages";
import LogoutButton from "./LogoutButton";

export default function Topbar({ session }) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href="/" className="brand">Textile Chain</Link>
        {session && (
          <nav>
            <Link href={`/dashboard/${session.role}`}>Dashboard</Link>
            <Link href="/batches">All batches</Link>
            {session.role !== "admin" && <Link href={`/actors/${session.actorId}`}>My profile</Link>}
            <span className="who">{session.name}<small>{ROLE_NAMES[session.role]}</small></span>
            <LogoutButton />
          </nav>
        )}
      </div>
    </header>
  );
}

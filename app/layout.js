import "@fontsource/schibsted-grotesk/400.css";
import "@fontsource/schibsted-grotesk/500.css";
import "@fontsource/schibsted-grotesk/600.css";
import "@fontsource/schibsted-grotesk/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./globals.css";
import { getSession } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Actor } from "@/lib/models";
import { ROLE_NAMES } from "@/lib/stages";
import Sidebar from "@/components/Sidebar";
import { statusOf } from "@/lib/documents";

export const metadata = { title: "Textile Chain", description: "Quality records for the cotton supply chain, from farm to importer" };

export default async function RootLayout({ children }) {
  const session = await getSession();
  let verified = null; // the account's verification status; null: unknown because the database could not be reached
  if (session && session.role !== "admin") {
    // If the database can't be reached, the sidebar still renders and the page
    // itself shows the "can't reach the database" message (app/error.js).
    try {
      await connectDB();
      verified = statusOf(await Actor.findOne({ actorId: session.actorId }, { verified: 1, verificationStatus: 1 }).lean());
    } catch {}
  }
  return (
    <html lang="en">
      <body className={session ? `role-${session.role}` : "signed-out"} data-actor={session?.actorId}>
        {session ? (
          <div className="shell">
            <Sidebar session={{ actorId: session.actorId, name: session.name, role: session.role }} roleName={ROLE_NAMES[session.role]} verified={verified} />
            <main className="main">{children}</main>
          </div>
        ) : <main>{children}</main>}
      </body>
    </html>
  );
}

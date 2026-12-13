import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { adminOverview } from "@/lib/services";
import { cachedDashboard } from "@/lib/cached";
import AdminView from "@/components/AdminView";
import DashboardView from "@/components/DashboardView";
import { connectDB } from "@/lib/db";
import { Actor } from "@/lib/models";
import { statusOf } from "@/lib/documents";

export const dynamic = "force-dynamic";

export default async function Dashboard({ params, searchParams }) {
  const { role } = await params;
  const { batch, correct } = await searchParams;
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== role) redirect(`/dashboard/${session.role}`); // each role sees only its own page
  if (role === "admin") return <AdminView session={session} {...JSON.parse(JSON.stringify(await adminOverview()))} />;
  // Read fresh on every visit (not cached): verified-only trading depends on it.
  await connectDB();
  const [data, me] = await Promise.all([cachedDashboard(session, batch, correct), Actor.findOne({ actorId: session.actorId }, { verified: 1, verificationStatus: 1 }).lean()]);
  return <DashboardView session={session} data={data} verification={statusOf(me)} />;
}

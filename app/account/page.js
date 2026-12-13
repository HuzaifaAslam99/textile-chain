import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { myVerification } from "@/lib/verification";
import AccountView from "@/components/AccountView";

export const dynamic = "force-dynamic";

// FR9.5, FR9.6: the account holder gives verification details and documents, and sees the decision.
export default async function Account() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role === "admin") redirect("/dashboard/admin");
  const v = JSON.parse(JSON.stringify(await myVerification(session)));
  return <AccountView v={v} actorId={session.actorId} />;
}

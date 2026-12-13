import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { cachedProfile } from "@/lib/cached";
import ActorView from "@/components/ActorView";

export const dynamic = "force-dynamic";

export default async function ActorPage({ params }) {
  const { actorId } = await params;
  const session = await getSession();
  if (!session) redirect("/login");
  const data = await cachedProfile(actorId);
  if (!data) notFound();
  return <ActorView data={data} isMe={session.actorId === actorId} />;
}

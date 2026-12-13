import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { cachedBatches } from "@/lib/cached";
import BatchesView from "@/components/BatchesView";

export const dynamic = "force-dynamic";

// Browse every batch chain: who supplied each stage, their score and the batch's status.
export default async function Batches({ searchParams }) {
  if (!(await getSession())) redirect("/login");
  const { q = "", status = "" } = await searchParams;
  return <BatchesView data={await cachedBatches(q, status)} q={q} status={status} />;
}

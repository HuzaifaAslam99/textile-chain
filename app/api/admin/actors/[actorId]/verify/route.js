import { handler } from "@/lib/api";
import { reviewVerification } from "@/lib/verification";

// FR14.1: approve or reject an account's verification documents.
// Body: { decision: "approve" | "reject", reason, checks } (a rejection needs a reason;
// an approval needs every checklist item confirmed in checks).
export const POST = handler(async ({ req, session, params }) => {
  const body = await req.json().catch(() => ({}));
  return reviewVerification(session, params.actorId, { decision: body.decision || "approve", reason: body.reason, checks: Array.isArray(body.checks) ? body.checks : [] });
});

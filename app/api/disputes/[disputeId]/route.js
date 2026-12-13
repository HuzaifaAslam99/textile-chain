import { handler } from "@/lib/api";
import { disputeAction } from "@/lib/services";

// M9 FE-4/FE-5: respond, propose, accept, lab (laboratory report) or rule (administrator).
export const POST = handler(async ({ req, session, params }) => {
  const form = await req.formData();
  const fields = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
  return disputeAction({ disputeId: params.disputeId, actor: session, action: form.get("action"), fields, file: form.get("evidence") });
});

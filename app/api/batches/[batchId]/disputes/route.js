import { handler } from "@/lib/api";
import { fileDispute } from "@/lib/services";

// M9 FE-4: an actor in the chain files a dispute with a reason and an evidence file.
export const POST = handler(async ({ req, session, params }) => {
  const form = await req.formData();
  return fileDispute({ batchId: params.batchId, actor: session, against: form.get("against"), reason: form.get("reason"), file: form.get("evidence") });
});

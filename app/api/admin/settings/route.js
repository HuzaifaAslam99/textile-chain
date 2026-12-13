import { handler } from "@/lib/api";
import { updateSettings } from "@/lib/platform";

// FR14.5: an administrator changes thresholds; the change and its reason are written to the ledger.
export const POST = handler(async ({ req, session }) => {
  const { values = {}, reason } = await req.json();
  return updateSettings(session, values, reason);
});

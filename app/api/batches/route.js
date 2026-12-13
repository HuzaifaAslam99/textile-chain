import { handler } from "@/lib/api";
import { recordEntry, newBatchId } from "@/lib/services";

// Farmer registers a batch: creates the batch and its farm-stage entry (seq 0).
export const POST = handler(async ({ req, session }) => {
  const body = await req.json();
  return recordEntry({ batchId: newBatchId(), actor: session, body, isNewBatch: true });
});

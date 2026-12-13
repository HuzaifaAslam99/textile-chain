import { handler } from "@/lib/api";
import { recordEntry } from "@/lib/services";

export const POST = handler(async ({ req, session, params }) =>
  recordEntry({ batchId: params.batchId, actor: session, body: await req.json() }));

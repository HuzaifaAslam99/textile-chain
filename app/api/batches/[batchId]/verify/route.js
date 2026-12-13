import { handler } from "@/lib/api";
import { verifyBatch } from "@/lib/services";

export const GET = handler(async ({ params }) => verifyBatch(params.batchId));

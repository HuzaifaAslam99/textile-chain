import { handler } from "@/lib/api";
import { submitForReview } from "@/lib/verification";

// FR9.5: the account holder sends its details and documents to the administrator.
export const POST = handler(async ({ session }) => submitForReview(session));

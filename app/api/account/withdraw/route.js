import { handler } from "@/lib/api";
import { withdrawFromReview } from "@/lib/verification";

// FR9.5: the account holder takes its request out of review to change something.
export const POST = handler(async ({ session }) => withdrawFromReview(session));

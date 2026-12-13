import { handler } from "@/lib/api";
import { saveDetails } from "@/lib/verification";

// FR9.5: the details typed in for verification (name, CNIC, NTN, address or land).
export const POST = handler(async ({ req, session }) => saveDetails(session, await req.json()));

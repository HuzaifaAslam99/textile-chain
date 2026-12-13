import { handler } from "@/lib/api";
import { runIntegrityCheck, AppError } from "@/lib/services";

// M1 FE-7: re-verify every batch now (the same check runs nightly with npm run integrity).
export const POST = handler(async ({ session }) => {
  if (session.role !== "admin") throw new AppError("Administrators only", 403);
  return runIntegrityCheck();
});

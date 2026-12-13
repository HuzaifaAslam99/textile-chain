import { handler } from "@/lib/api";
import { clearSession } from "@/lib/auth";
export const POST = handler(async () => { await clearSession(); return { ok: true }; }, { open: true });

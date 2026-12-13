// Cached versions of the page data in views.js. A page's data is kept until the
// ledger changes: every write through an API route calls revalidateTag("ledger")
// (lib/api.js), so the next visit reads fresh data. The 60-second limit covers
// writes made outside the app, such as npm run seed or npm run tamper.
import { unstable_cache } from "next/cache";
import { dashboardData, actorProfile, batchesOverview } from "./views.js";

export const LEDGER_TAG = "ledger";
const opts = { tags: [LEDGER_TAG], revalidate: 60 };

// A dropped or corrupted connection (slow Wi-Fi, a VPN, antivirus that scans
// encrypted traffic) fails one query and resets the driver's connections. The
// page data is only read, so it is safe to try once more after a short pause.
const NETWORK = /MongoNetworkError|MongoServerSelectionError|PoolClearedError|ECONNRESET|ETIMEDOUT|bad record mac|buffering timed out/i;
async function retryOnce(fn) {
  try {
    return await fn();
  } catch (e) {
    if (!NETWORK.test(`${e?.name} ${e?.message} ${e?.cause?.name} ${e?.cause?.message}`)) throw e;
    await new Promise((r) => setTimeout(r, 1500));
    return fn();
  }
}

const dashboard = unstable_cache((actorId, role, name, selected, correct) => retryOnce(() => dashboardData({ actorId, role, name }, selected, correct)), ["dashboard-v2"], opts);
export const cachedDashboard = (session, selected, correct) => dashboard(session.actorId, session.role, session.name, selected ?? null, correct ?? null);
export const cachedProfile = unstable_cache((actorId) => retryOnce(() => actorProfile(actorId)), ["profile-v2"], opts);
export const cachedBatches = unstable_cache((q, status) => retryOnce(() => batchesOverview({ q, status })), ["batches-v2"], opts);

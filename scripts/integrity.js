// Nightly integrity run (M1 FE-7): re-verifies every batch and revokes the
// certificate of any whose chain fails (M9 FE-6). Schedule with cron or Task Scheduler:
//   npm run integrity
import mongoose from "mongoose";
import { runIntegrityCheck } from "../lib/services.js";

const r = await runIntegrityCheck();
console.log(`Checked ${r.checked} batches and the platform ledger (${r.platformEntries} entries) at ${r.at}. ${r.batchFailures} batches failed; platform ledger ${r.platformValid ? "intact" : "FAILED"}.`);
for (const f of r.failed) console.log(`  ${f.batchId}: broken at entry ${f.brokenAt}, ${f.reason}`);
await mongoose.disconnect();
process.exitCode = r.failed.length ? 1 : 0;

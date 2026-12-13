// Sets a new password for one account, for development and demos.
// Usage: npm run set-password -- <actorId> <newPassword>
// Only the password changes: the account's signing key, entries and score are untouched.
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { resolveMongoUri } from "../lib/mongo-uri.js";
import { Actor } from "../lib/models.js";

const [actorId, password] = process.argv.slice(2);
if (!actorId || !password) {
  console.error("Usage: npm run set-password -- <actorId> <newPassword>");
  process.exit(1);
}
if (password.length < 6) {
  console.error("The password must be at least 6 characters.");
  process.exit(1);
}
await mongoose.connect(await resolveMongoUri(process.env.MONGODB_URI));
const res = await Actor.updateOne({ actorId }, { $set: { passwordHash: await bcrypt.hash(password, 10) } });
if (res.matchedCount === 0) {
  console.error(`No account with actor ID "${actorId}". Actor IDs are case-sensitive.`);
  process.exitCode = 1;
} else {
  console.log(`Password changed for ${actorId}. Sign in with ${actorId} and the new password.`);
}
await mongoose.disconnect();

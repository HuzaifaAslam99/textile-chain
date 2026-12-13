// Creates two demo accounts per role, so a batch can be sent to one actor by
// name and the other can be shown to be locked out. Usage: npm run seed
import mongoose from "mongoose";
import { resolveMongoUri } from "../lib/mongo-uri.js";
import bcrypt from "bcryptjs";
import { Actor } from "../lib/models.js";
import { generateActorKeys } from "../lib/signing.js";

const DEMO = [
  ["farmer1", "Rahim Cotton Farm", "farmer"],
  ["mill1", "Faisalabad Textile Mill", "mill"],
  ["maker1", "Lahore Garments Ltd", "manufacturer"],
  ["import1", "EuroTex Importers", "importer"],
  ["farmer2", "Multan Growers Cooperative", "farmer"],
  ["mill2", "Karachi Spinning Mills", "mill"],
  ["maker2", "Sialkot Apparel Works", "manufacturer"],
  ["import2", "Nordic Cotton Trading", "importer"],
  ["admin1", "Platform Administrator", "admin"],
];

await mongoose.connect(await resolveMongoUri(process.env.MONGODB_URI));
const passwordHash = await bcrypt.hash("password123", 10);
for (const [actorId, name, role] of DEMO) {
  // Demo accounts count as verified, so their batches can be cleared for payment.
  await Actor.updateOne({ actorId }, { $setOnInsert: { actorId, name, role, passwordHash, ...generateActorKeys() }, $set: { verified: true, verificationStatus: "verified" } }, { upsert: true });
  console.log(`${role.padEnd(13)} ${actorId} / password123`);
}
console.log("Run npm run rescore to record every account's Reliability Score in the platform ledger.");
await mongoose.disconnect();

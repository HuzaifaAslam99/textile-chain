// Digital signatures: every actor has an Ed25519 key pair. Each ledger entry's
// hash is signed with the key of the actor who wrote it, so an entry can't be
// re-written "as" someone else even by someone who recomputes the hashes.
// Private keys are stored encrypted (AES-256-GCM) with LEDGER_KEY from the env.
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign, verify,
  createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";

const masterKey = () => {
  const secret = process.env.LEDGER_KEY;
  if (!secret) throw new Error("LEDGER_KEY is not set in .env.local");
  return createHash("sha256").update(secret).digest(); // 32 bytes
};

export function generateActorKeys() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pem = privateKey.export({ type: "pkcs8", format: "pem" });
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey(), iv);
  const enc = Buffer.concat([cipher.update(pem, "utf8"), cipher.final()]);
  return {
    publicKey: publicKey.export({ type: "spki", format: "pem" }),
    encryptedPrivateKey: [iv, cipher.getAuthTag(), enc].map((b) => b.toString("base64")).join("."),
  };
}

function decryptPrivateKey(encrypted) {
  const [iv, tag, enc] = encrypted.split(".").map((s) => Buffer.from(s, "base64"));
  const d = createDecipheriv("aes-256-gcm", masterKey(), iv);
  d.setAuthTag(tag);
  return createPrivateKey(Buffer.concat([d.update(enc), d.final()]).toString("utf8"));
}

export const signHash = (hash, encryptedPrivateKey) =>
  sign(null, Buffer.from(hash, "hex"), decryptPrivateKey(encryptedPrivateKey)).toString("base64");

export function verifySignature(hash, signature, publicKeyPem) {
  if (!signature || !publicKeyPem) return false;
  try {
    return verify(null, Buffer.from(hash, "hex"), createPublicKey(publicKeyPem), Buffer.from(signature, "base64"));
  } catch {
    return false;
  }
}

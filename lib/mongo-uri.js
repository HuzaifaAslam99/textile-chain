// Some ISPs refuse the DNS "SRV" lookup that mongodb+srv:// links need
// (error: querySrv ECONNREFUSED). This does that one lookup through public
// DNS (Google, Cloudflare) and turns the link into a normal mongodb:// link,
// which only needs ordinary lookups that every network allows.
// Set MONGO_DNS=off in .env.local to skip this and use the link as written.
import { promises as dns } from "node:dns";

export async function resolveMongoUri(uri) {
  if (!uri) throw new Error("MONGODB_URI is not set in .env.local");
  if (!uri.startsWith("mongodb+srv://") || process.env.MONGO_DNS === "off") return uri;

  const url = new URL(uri);
  const resolver = new dns.Resolver();
  resolver.setServers(["8.8.8.8", "1.1.1.1"]);

  let srv, txt = [];
  try {
    srv = await resolver.resolveSrv(`_mongodb._tcp.${url.hostname}`);
  } catch {
    return uri; // public DNS unreachable too: let the driver try the normal way
  }
  try { txt = await resolver.resolveTxt(url.hostname); } catch {}

  const params = new URLSearchParams(txt.map((r) => r.join("")).join("&")); // e.g. authSource, replicaSet
  params.set("tls", "true");
  for (const [k, v] of url.searchParams) params.set(k, v); // the user's own options win
  const auth = url.username ? `${url.username}:${url.password}@` : "";
  const hosts = srv.map((r) => `${r.name}:${r.port}`).join(",");
  return `mongodb://${auth}${hosts}${url.pathname || "/"}?${params}`;
}

// Same address with the password hidden, for logs.
export const maskUri = (uri) => uri.replace(/:\/\/([^:@/]+):[^@]*@/, "://$1:****@");

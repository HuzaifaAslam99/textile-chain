import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const nextConfig = {
  serverExternalPackages: ["mongoose"],
  // Pins the project root, so a stray package-lock.json in a parent folder
  // (for example C:\Users\<name>) is not mistaken for the workspace.
  outputFileTracingRoot: dirname(fileURLToPath(import.meta.url)),
  // The browser keeps pages it has shown for 60 seconds, so going back to one is
  // instant. Recording an entry or a dispute step refreshes them straight away.
  experimental: { staleTimes: { dynamic: 60, static: 300 } },
  // Keeps the development badge away from the Sign out link in the sidebar.
  devIndicators: { position: "bottom-right" },
};
export default nextConfig;

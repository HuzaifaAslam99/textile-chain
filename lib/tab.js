// The account this browser tab was showing when it loaded (set on <body> by the
// root layout). Sent with every write, so the server can tell when another tab
// has since signed in as someone else (lib/api.js).
export function tabHeaders() {
  const id = typeof document !== "undefined" ? document.body.dataset.actor : "";
  return id ? { "x-tab-actor": id } : {};
}

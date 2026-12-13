// Supply chain order. Index = stage number stored on each ledger entry.
export const STAGES = [
  { key: "farm", label: "Farm", role: "farmer" },
  { key: "mill", label: "Textile Mill", role: "mill" },
  { key: "manufacturing", label: "Manufacturer", role: "manufacturer" },
  { key: "import", label: "Importer", role: "importer" },
];
export const ROLES = STAGES.map((s) => s.role);
export const ROLE_LABELS = { farmer: "Farmer", mill: "Textile Mill", manufacturer: "Manufacturer", importer: "Importer" };
export const stageForRole = (role) => STAGES.findIndex((s) => s.role === role);
export const GRADES = ["A", "B", "C", "D"]; // A = best
// Administrators are not a supply chain stage: they verify accounts, run
// integrity checks and rule on escalated disputes.
export const ROLE_NAMES = { ...ROLE_LABELS, admin: "Administrator" };

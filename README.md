# Textile Chain: 30% build

Next.js 15 + MongoDB. Contains basic login, M1 Ledger, rule checks at dispatch, M4 Honesty Score and M9 Certification.

## Setup

1. `npm install`
2. Copy `.env.example` to `.env.local`. Set `MONGODB_URI` (local MongoDB or Atlas), a long random `JWT_SECRET` and a long random `LEDGER_KEY`.
   Never change `LEDGER_KEY` once accounts exist: it unlocks every actor's signing key.
3. `npm run seed` creates four demo accounts, all with password `password123`:
   farmer1 (Farmer), mill1 (Textile Mill), maker1 (Manufacturer), import1 (Importer)
4. `npm run dev` and open http://localhost:3000
5. Optional: `npm run test:ledger` tests the hash chain, signatures and rules offline.

## How it works

- **Ledger (M1):** each batch is a chain of entries, one per stage: Farm → Mill → Manufacturer → Importer.
  Each entry's `hash` = SHA-256 of its fields + the previous entry's hash (`lib/ledger.js`).
  Each entry is also **signed** with the writing actor's Ed25519 key (`lib/signing.js`), so recomputing
  the hashes after an edit is still caught. A unique index on (batchId, seq) stops two entries being written at the same position.
- **Rule checks at dispatch (`lib/rules.js`):** defect rate (max 5% trash at farm, 2% after),
  grade can't improve downstream, yield ratio range per stage, GSM drift max 5%.
  A failing entry is still recorded, but the batch becomes **Blocked** and can't move forward.
  A batch whose chain is broken refuses new entries.
- **All batches (`/batches`):** browse every chain with each stage's actor and their honesty score; search by batch or actor ID, filter by status.
- **Honesty score (M4):** passed entries ÷ total entries per actor, shown on the dashboard and the profile page.
- **Certificate (M9):** `/certificate/<batchId>` is public (no login) and is worked out live:
  Cleared for payment / Payment not recommended / Invalid (chain broken) / Not yet certified.

## Demo script

1. **Clean batch:** farmer1 registers (Grade A, 1000 kg, trash 3%) → mill1 (A, 600 kg, 1%, 180 GSM)
   → maker1 (B, 560 kg, 1.5%, 182 GSM) → import1 (B, 555 kg, 1%, 181 GSM). Open the certificate: **Cleared for payment**.
2. **Fraud blocked:** new batch; at the mill enter 180 GSM, then the manufacturer enters 150 GSM.
   The batch is blocked, the certificate says **Payment not recommended**, and maker1's honesty score drops.
3. **Tamper:** `npm run tamper -- <batchId> 0 quantityKg 1500`, then click **Verify chain** on the batch page.
   It shows the chain broken at entry #0 with the reason, and the certificate turns **Invalid**.
   If asked "what if the attacker also recomputes the hash?", the signature check still fails (proved in `npm run test:ledger`).

Not in this build: Google login, document verification, disputes, PDF/QR certificates, notifications, ML model, graph module, OCR, Urdu.

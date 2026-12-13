// M9 FE-7: the certificate as a PDF with its number, QR code, status and stage summary.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { STAGES } from "./stages.js";
import { STATUS_TEXT } from "./certificate.js";

const INK = rgb(0.118, 0.165, 0.169), SOFT = rgb(0.333, 0.384, 0.373), LINE = rgb(0.84, 0.86, 0.84);
const TONE = { cleared: rgb(0.184, 0.42, 0.31), revoked: rgb(0.66, 0.2, 0.18), not_issued: SOFT };
// The standard PDF fonts only cover Latin-1, so anything else becomes a plain equivalent.
const plain = (s) => String(s ?? "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[–—]/g, "-").replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");

function wrap(text, font, size, width) {
  const lines = [];
  let line = "";
  for (const word of plain(text).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) > width && line) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** data: { batchId, certificateNo, issuedAt, url, status, conditions, stageEntries, actors, revokedAt, revokeReason } */
export async function certificatePdf(data) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Textile Chain certificate ${data.certificateNo}`);
  pdf.setAuthor("Textile Chain");
  const page = pdf.addPage([595.28, 841.89]); // A4
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const L = 56, W = 595.28 - 2 * L;
  let y = 790;
  const draw = (t, opts = {}) => page.drawText(plain(t), { x: opts.x ?? L, y, size: opts.size ?? 10, font: opts.bold ? bold : font, color: opts.color ?? INK });

  draw("Textile Chain", { bold: true, size: 13 });
  y -= 16; draw("Certificate of supply chain record", { color: SOFT });
  const qr = await pdf.embedPng(await QRCode.toBuffer(data.url, { margin: 1, width: 240, errorCorrectionLevel: "M" }));
  page.drawImage(qr, { x: L + W - 96, y: 700, width: 96, height: 96 });
  page.drawText("Scan to check online", { x: L + W - 96, y: 690, size: 7.5, font, color: SOFT });

  y -= 34; draw(`Batch ${data.batchId}`, { bold: true, size: 18 });
  y -= 20; draw(`Certificate number ${data.certificateNo}`, { size: 11 });
  y -= 15; draw(`Issued ${new Date(data.issuedAt).toUTCString().slice(5, 16)}. Checked ${new Date().toUTCString().slice(5, 22)} UTC.`, { color: SOFT });

  y -= 50;
  const tone = TONE[data.status] || rgb(0.6, 0.42, 0.07);
  page.drawRectangle({ x: L, y: y - 14, width: W, height: 44, borderColor: tone, borderWidth: 1.5 });
  page.drawText(plain(STATUS_TEXT[data.status]), { x: L + 12, y: y + 4, size: 16, font: bold, color: tone });
  if (data.revokedAt) page.drawText(plain(`Revoked ${new Date(data.revokedAt).toUTCString().slice(5, 16)}`), { x: L + 12, y: y - 8, size: 9, font, color: SOFT });
  y -= 40;
  if (data.revokeReason) for (const l of wrap(`Reason: ${data.revokeReason}`, font, 10, W)) { draw(l); y -= 13; }

  y -= 14; draw("Conditions for payment", { bold: true, size: 11 }); y -= 16;
  for (const c of data.conditions) {
    draw(c.ok ? "Met" : "Not met", { bold: true, color: c.ok ? TONE.cleared : TONE.revoked });
    for (const l of wrap(c.label + (c.detail ? `. ${c.detail}` : ""), font, 10, W - 60)) { draw(l, { x: L + 60 }); y -= 13; }
    y -= 3;
  }

  y -= 14; draw("Record of each stage", { bold: true, size: 11 }); y -= 18;
  const cols = [["Stage", 0], ["Recorded by", 90], ["Grade", 250], ["Quantity", 295], ["GSM", 360], ["Defects", 400], ["Checks", 450]];
  for (const [h, x] of cols) draw(h, { x: L + x, bold: true, size: 9, color: SOFT });
  y -= 6; page.drawLine({ start: { x: L, y }, end: { x: L + W, y }, thickness: 0.8, color: INK }); y -= 14;
  for (const e of data.stageEntries) {
    const row = [STAGES[e.stage].label, data.actors[e.actorId]?.name || e.actorId, e.grade, `${e.quantityKg} kg`, e.gsm ?? "-", `${e.defectRate}%`, e.passed ? "Passed" : "Failed"];
    row.forEach((v, i) => draw(String(v).slice(0, i === 1 ? 30 : 20), { x: L + cols[i][1], size: 9.5, color: i === 6 && !e.passed ? TONE.revoked : INK }));
    y -= 8; page.drawLine({ start: { x: L, y }, end: { x: L + W, y }, thickness: 0.5, color: LINE }); y -= 14;
  }

  y -= 16;
  for (const l of wrap("Every entry is linked to the one before it by its SHA-256 hash and signed with the Ed25519 key of the actor who recorded it. "
    + "The status above was recalculated from the ledger when this file was made; scan the QR code for the current status. "
    + "Textile Chain does not hold or move money: the status tells the buyer whether to release payment through their own bank.", font, 9, W)) { draw(l, { size: 9, color: SOFT }); y -= 12; }
  page.drawText(plain(data.url), { x: L, y: 40, size: 8, font, color: SOFT });
  return pdf.save();
}

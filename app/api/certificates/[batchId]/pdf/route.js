import { NextResponse } from "next/server";
import { certificateFor } from "@/lib/services";
import { certificatePdf } from "@/lib/pdf";

// M9 FE-7: public PDF of the certificate, recalculated when it is downloaded.
export async function GET(req, { params }) {
  const { batchId } = await params;
  const c = await certificateFor(batchId);
  if (!c || !c.certificate) return NextResponse.json({ error: "No certificate for this batch" }, { status: 404 });
  const bytes = await certificatePdf({
    batchId, certificateNo: c.certificate.certificateNo, issuedAt: c.certificate.issuedAt,
    url: `${req.nextUrl.origin}/certificate/${batchId}`, status: c.status, conditions: c.conditions,
    stageEntries: c.entries, actors: c.actors, revokedAt: c.certificate.revokedAt, revokeReason: c.certificate.revokeReason,
  });
  return new NextResponse(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="certificate-${batchId}.pdf"` },
  });
}

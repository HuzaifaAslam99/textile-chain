import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { documentFor } from "@/lib/verification";

// Opens a verification document. Only its owner and administrators may (FR9.5).
export async function GET(req, { params }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  try {
    const doc = await documentFor((await params).hash, session);
    if (!doc) return NextResponse.json({ error: "Document not found" }, { status: 404 });
    const body = Buffer.isBuffer(doc.data) ? doc.data : Buffer.from(doc.data.buffer ?? doc.data);
    return new NextResponse(body, {
      headers: {
        "Content-Type": doc.mimeType, "Content-Disposition": `inline; filename="${encodeURIComponent(doc.fileName)}"`,
        "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store", "X-Content-SHA256": doc.hash,
      },
    });
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { evidenceFor, AppError } from "@/lib/services";

// Download an evidence file. Only the dispute's two parties and administrators may open it.
export async function GET(req, { params }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  try {
    const ev = await evidenceFor((await params).hash, session);
    if (!ev) return NextResponse.json({ error: "Evidence not found" }, { status: 404 });
    // lean() returns a Buffer or a BSON Binary depending on the driver; both become an exact copy here.
    const body = Buffer.isBuffer(ev.data) ? ev.data : Buffer.from(ev.data.buffer ?? ev.data);
    return new NextResponse(body, {
      headers: { "Content-Type": ev.mimeType, "Content-Disposition": `attachment; filename="${encodeURIComponent(ev.fileName)}"`, "X-Content-SHA256": ev.hash },
    });
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

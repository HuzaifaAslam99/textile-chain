import { notFound } from "next/navigation";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { certificateFor } from "@/lib/services";
import { getSession } from "@/lib/auth";
import CertificateView from "@/components/CertificateView";

export const dynamic = "force-dynamic";

// Public page: a buyer can open it without an account (M9 FE-1, FE-3).
export default async function Certificate({ params }) {
  const { batchId } = await params;
  const data = await certificateFor(batchId);
  if (!data) notFound();
  const h = await headers();
  const url = `${h.get("x-forwarded-proto") || "http"}://${h.get("host")}/certificate/${batchId}`;
  const qrSvg = data.certificate ? await QRCode.toString(url, { type: "svg", margin: 0, color: { dark: "#1e2a2b", light: "#ffffff" } }) : null;
  return <CertificateView {...data} qrSvg={qrSvg} signedIn={Boolean(await getSession())} />;
}

import { STATUS_TEXT } from "@/lib/documents";
import { ROLE_NAMES } from "@/lib/stages";
import VerificationForms from "./VerificationForms";

const day = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const TONE = { verified: "good", pending: "warn", rejected: "bad", unverified: "neutral" };

// FR9.5, FR9.6: verification details, documents and the administrator's decision.
export default function AccountView({ v, actorId }) {
  const locked = v.status === "verified";
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="kicker">{ROLE_NAMES[v.role]}, actor ID <span className="mono">{actorId}</span></p>
          <h1>Account verification</h1>
          <p className="muted">Send your details and documents here. An administrator checks them, and once your account is verified you can register, record, send and receive batches.</p>
        </div>
        <span className={`tag tag-${TONE[v.status]}`}>{STATUS_TEXT[v.status]}</span>
      </header>

      {v.status === "rejected" && (
        <div className="banner banner-bad" role="alert"><div className="reject-banner">
          <strong>Your verification was rejected.</strong>
          <div className="reject-reason"><span className="reject-label">Reason from the administrator</span><blockquote>{v.rejectReason}</blockquote></div>
          <p>Correct your details or documents below, then submit them for review again.</p>
        </div></div>
      )}
      {v.status === "pending" && <div className="banner banner-warn"><div><strong>Waiting for review.</strong> You sent your details and documents, and they are locked while an administrator reviews them. To change something, use Withdraw to edit below.</div></div>}
      {locked && <div className="banner banner-good"><div><strong>Verified{v.verifiedAt ? ` on ${day(v.verifiedAt)}` : ""}.</strong> Your documents are locked. Ask an administrator if they change.</div></div>}

      <VerificationForms role={v.role} status={v.status} details={v.details} documents={v.documents} locked={locked} />
      <p className="muted small">JPG, PNG, WebP or PDF, up to 5 MB each. The file type is checked from its content. Only you and the platform's administrators can see these files and your identity and tax numbers; they are never shown on certificates or to other accounts.</p>
    </div>
  );
}

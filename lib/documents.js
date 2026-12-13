// FR9.5, FR14.1: what each account provides for verification, and what the
// administrator checks. Pure, unit-tested (tests/unit/m1-gaps.test.js,
// tests/unit/verification.test.js).
export const MAX_DOC_BYTES = 5 * 1024 * 1024;

export const DOC_KINDS = {
  cnic_front: { label: "CNIC, front", help: "Photo or scan of the front, showing the name, photo and CNIC number" },
  cnic_back: { label: "CNIC, back", help: "Photo or scan of the back, showing the address" },
  land_record: { label: "Land record (Fard)", help: "The Fard for the land the cotton is grown on, showing the owner's name and the area" },
  ntn: { label: "NTN certificate or company registration", help: "FBR NTN certificate, or the SECP certificate of incorporation" },
  passport: { label: "Passport, photo page", help: "The account holder's passport page with the photo, name and passport number" },
  company_registration: { label: "Company registration certificate", help: "The certificate from the official business register of your country, showing the company name and registration number" },
};

const isFarmer = (role) => role === "farmer";

// An importer can be based in Pakistan (CNIC and NTN, checked on FBR) or abroad
// (passport and the company's registration in its own country). Everyone else is in Pakistan.
export const BASED = { pakistan: "Pakistan", abroad: "Another country" };
export const basedOf = (role, details) => (role === "importer" && details?.based === "abroad" ? "abroad" : "pakistan");
const isAbroad = (role, based) => role === "importer" && based === "abroad";

export const requiredDocs = (role, based) =>
  isFarmer(role) ? ["cnic_front", "cnic_back", "land_record"]
  : isAbroad(role, based) ? ["passport", "company_registration"]
  : ["cnic_front", "cnic_back", "ntn"];
// Kinds an account may upload: an importer may hold either set while it decides.
const allowedDocs = (role) => (role === "importer" ? [...requiredDocs(role, "pakistan"), ...requiredDocs(role, "abroad")] : requiredDocs(role));

// Documents shown together on one card.
export const DOC_GROUPS = (role, based) => isAbroad(role, based)
  ? [
      { title: "Passport", help: DOC_KINDS.passport.help + ".", kinds: ["passport"] },
      { title: "Company registration", help: DOC_KINDS.company_registration.help + ".", kinds: ["company_registration"] },
    ]
  : [
      { title: "CNIC", help: "Both sides of the account holder's national identity card.", kinds: ["cnic_front", "cnic_back"] },
      isFarmer(role)
        ? { title: "Land record (Fard)", help: DOC_KINDS.land_record.help + ".", kinds: ["land_record"] }
        : { title: "NTN or business registration", help: DOC_KINDS.ntn.help + ".", kinds: ["ntn"] },
    ];

// The details typed in, which the administrator compares with the documents and
// with FBR's online records. Visible only to the account holder and administrators.
export const DETAIL_FIELDS = (role, based) => isAbroad(role, based)
  ? [
      { key: "businessName", label: "Registered company name", placeholder: "As on the registration certificate" },
      { key: "country", label: "Country of registration", placeholder: "Germany" },
      { key: "registrationNumber", label: "Company registration number", placeholder: "HRB 123456" },
      { key: "address", label: "Company address", placeholder: "Hafenstrasse 4, 20457 Hamburg" },
      { key: "legalName", label: "Account holder's name as on passport", placeholder: "Anna Schmidt" },
      { key: "phone", label: "Phone number with country code", placeholder: "+49 40 1234567" },
    ]
  : isFarmer(role)
  ? [
      { key: "legalName", label: "Name as on CNIC", placeholder: "Muhammad Rahim" },
      { key: "cnic", label: "CNIC number", placeholder: "35202-1234567-1" },
      { key: "district", label: "District", placeholder: "Rahim Yar Khan" },
      { key: "tehsil", label: "Tehsil", placeholder: "Sadiqabad" },
      { key: "landAcres", label: "Land area in acres", placeholder: "12.5", type: "number" },
      { key: "mobile", label: "Mobile number", placeholder: "0300 1234567" },
    ]
  : [
      { key: "businessName", label: "Registered business name", placeholder: "As on the NTN certificate" },
      { key: "ntn", label: "NTN", placeholder: "1234567-8", hint: "Sole proprietor? Your CNIC number is your NTN." },
      { key: "cnic", label: "CNIC number of the account holder", placeholder: "35202-1234567-1" },
      { key: "address", label: "Business address", placeholder: "Plot 12, Industrial Estate, Faisalabad" },
      { key: "mobile", label: "Mobile number", placeholder: "0300 1234567" },
    ];

const digits = (s) => String(s ?? "").replace(/\D/g, "");
export const formatCnic = (s) => { const d = digits(s); return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`; };
export const maskCnic = (s) => { const d = digits(s); return d.length === 13 ? `${d.slice(0, 5)}-*******-${d.slice(12)}` : ""; };

/** Validates the typed details. Returns { details, errors }. */
export function validateDetails(role, input = {}) {
  const errors = [];
  const out = {};
  let based;
  if (role === "importer") {
    based = input.based;
    if (!BASED[based]) { errors.push("Choose where your business is registered"); based = "pakistan"; }
    out.based = based;
  }
  const fields = DETAIL_FIELDS(role, based);
  for (const f of fields) {
    const raw = String(input[f.key] ?? "").trim();
    if (!raw) { errors.push(`${f.label} is required`); continue; }
    if (raw.length > 160) { errors.push(`${f.label} is too long`); continue; }
    out[f.key] = raw;
  }
  // Numbers may contain only digits, spaces and dashes (and a leading + on a mobile number).
  const label = (key) => fields.find((f) => f.key === key).label;
  for (const key of ["cnic", "ntn", "mobile", "phone"]) {
    if (out[key] && !(key === "mobile" || key === "phone" ? /^\+?[\d\s-]+$/ : /^[\d\s-]+$/).test(out[key])) {
      errors.push(`${label(key)} can contain only numbers and dashes`);
      delete out[key];
    }
  }
  if (out.legalName && !/^[\p{L}][\p{L}\s.'-]*$/u.test(out.legalName)) errors.push(`${label("legalName")} can contain only letters, spaces and dots`);
  if (out.businessName && !/\p{L}/u.test(out.businessName)) errors.push(`${label("businessName")} must contain letters`);
  if (out.country && !/^[\p{L}][\p{L}\s.'-]*$/u.test(out.country)) errors.push("Country can contain only letters");
  if (out.country && /^pakistan$/i.test(out.country)) errors.push("For a business registered in Pakistan, choose Pakistan above and give its NTN");
  if (out.registrationNumber && !(/\d/.test(out.registrationNumber) && /^[\p{L}\d][\p{L}\d\s./-]{2,39}$/u.test(out.registrationNumber)))
    errors.push("Company registration number must contain digits, and only letters, digits, spaces, dots, slashes and dashes");
  if (out.phone) {
    const d = digits(out.phone);
    if (!out.phone.startsWith("+") || d.length < 8 || d.length > 15) errors.push("Phone number must start with + and the country code, like +49 40 1234567");
    else out.phone = out.phone.replace(/\s+/g, " ");
  }
  if (out.district && !/^[\p{L}][\p{L}\s.'-]*$/u.test(out.district)) errors.push("District can contain only letters");
  if (out.tehsil && !/^[\p{L}][\p{L}\s.'-]*$/u.test(out.tehsil)) errors.push("Tehsil can contain only letters");
  if (out.address && !/\p{L}/u.test(out.address)) errors.push(`${label("address")} must contain letters`);
  if (out.cnic) {
    if (digits(out.cnic).length !== 13) errors.push("CNIC number must have 13 digits, like 35202-1234567-1");
    else out.cnic = formatCnic(out.cnic);
  }
  if (out.ntn) {
    // A business NTN is 7 digits with a check digit (1234567-8); an individual's NTN is their CNIC.
    const d = digits(out.ntn);
    if (d.length === 8) out.ntn = `${d.slice(0, 7)}-${d.slice(7)}`;
    else if (d.length === 7) out.ntn = d;
    else if (d.length === 13) out.ntn = formatCnic(d);
    else errors.push("NTN must be 7 digits with its check digit (1234567-8), or a 13-digit CNIC for an individual");
  }
  if (out.mobile) {
    const d = digits(out.mobile).replace(/^92/, "0");
    if (!/^03\d{9}$/.test(d)) errors.push("Mobile number must be a Pakistani mobile number, like 0300 1234567");
    else out.mobile = `${d.slice(0, 4)} ${d.slice(4)}`;
  }
  if (out.landAcres) {
    const a = Number(out.landAcres);
    if (!/^\d+(\.\d+)?$/.test(String(out.landAcres)) || !(a > 0 && a <= 10000)) errors.push("Land area must be a number of acres above 0");
    else out.landAcres = a;
  }
  return { details: out, errors };
}

// What the administrator confirms before approving (FR14.1). Every item must be ticked.
export const CHECKLIST = (role, based) => isAbroad(role, based) ? [
  { key: "name_matches", label: "The name on the passport matches the account holder's name typed in" },
  { key: "company_matches", label: "The registration certificate shows the company name and number typed in" },
  { key: "company_registered", label: "The company is in its country's official business register under this number" },
] : [
  { key: "name_matches", label: "The name on the CNIC matches the account" },
  { key: "cnic_matches", label: "The CNIC number on the card matches the one typed in" },
  ...(isFarmer(role)
    ? [{ key: "land_matches", label: "The Fard is in the same name, and shows about the land area typed in" }]
    : [
        { key: "fbr_name", label: "FBR's NTN Inquiry shows this number under this business name" },
        { key: "fbr_active", label: "The number is on FBR's Active Taxpayers List (IT)" },
      ]),
];
export const FBR_VERIFY_URL = "https://e.fbr.gov.pk/";
// FBR's search takes the number without dashes.
export const fbrSearchNumber = (ntn) => String(ntn ?? "").replace(/\D/g, "");

/**
 * A note for the administrator about whose NTN this is. An individual's NTN is their CNIC,
 * so a 13-digit NTN that is not the account holder's CNIC belongs to someone else (often
 * the owner, when an employee runs the account). Not a reason to reject on its own.
 */
export function ntnOwnerNote(details) {
  const ntn = digits(details?.ntn), cnic = digits(details?.cnic);
  if (ntn.length === 13 && cnic.length === 13)
    return ntn === cnic
      ? { tone: "good", text: "Individual NTN. It is the account holder's own CNIC." }
      : { tone: "warn", text: "Individual NTN belonging to a different person than the account holder. Check that the NTN certificate names the business owner, and how the account holder is connected to them." };
  if (ntn.length === 7 || ntn.length === 8) return { tone: "neutral", text: "Company or partnership NTN. It is not linked to a CNIC." };
  return null;
}

// The file type is read from the file's first bytes, not trusted from its name
// or the browser: JPG, PNG, WebP or PDF only.
export function sniffType(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const at = (i, ...v) => v.every((x, k) => b[i + k] === x);
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  return null;
}

/** Returns an error message for a file that may not be uploaded, or null. */
export function documentProblem({ role, kind, size, bytes }) {
  if (!allowedDocs(role).includes(kind)) return `A ${role} account does not upload ${DOC_KINDS[kind]?.label || "this document"}`;
  if (!size) return "The file is empty. Choose a JPG, PNG, WebP or PDF file";
  if (size > MAX_DOC_BYTES) return "Documents can be at most 5 MB";
  if (!sniffType(bytes)) return "Upload a JPG, PNG, WebP or PDF file";
  return null;
}

// The status an account shows. Accounts verified before documents existed count as verified.
export const statusOf = (a) => (a?.verified ? "verified" : a?.verificationStatus || "unverified");
export const STATUS_TEXT = { unverified: "Not verified", pending: "Verification pending", verified: "Verified", rejected: "Verification rejected" };

// Every required document is uploaded.
export const docsComplete = (role, documents = [], details) => requiredDocs(role, basedOf(role, details)).every((k) => documents.some((d) => d.kind === k));
// Every required detail is filled in and valid.
export const detailsComplete = (role, details) => Boolean(details) && validateDetails(role, details).errors.length === 0;
/** What is still missing before an account can be sent for review, as labels the account holder understands. */
export function missingForReview(role, documents = [], details) {
  const docs = requiredDocs(role, basedOf(role, details)).filter((k) => !documents.some((d) => d.kind === k)).map((k) => DOC_KINDS[k].label);
  return [...(detailsComplete(role, details) ? [] : ["your details"]), ...docs];
}
// Ready for the administrator: documents and details both complete.
export const readyForReview = (role, documents, details) => docsComplete(role, documents, details) && detailsComplete(role, details);

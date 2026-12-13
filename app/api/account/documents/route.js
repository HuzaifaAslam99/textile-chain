import { handler } from "@/lib/api";
import { uploadDocument } from "@/lib/verification";

// FR9.5: upload one verification document (form fields: kind, file).
export const POST = handler(async ({ req, session }) => {
  const form = await req.formData();
  return uploadDocument(session, String(form.get("kind") || ""), form.get("file"));
});

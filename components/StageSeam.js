import { STAGES } from "@/lib/stages";

// The batch's four stages as swatch tags joined by a stitched seam.
// Each tag: done (passed), failed, broken (integrity failure) or waiting.
export default function StageSeam({ entries, chain }) {
  const stoppedAt = entries.findIndex((e) => !e.passed);
  return (
    <ol className="seam" aria-label="Supply chain stages">
      {STAGES.map((s, i) => {
        const e = entries.find((x) => x.stage === i);
        const r = e && chain?.results?.find((x) => x.seq === e.seq);
        const state = !e ? "waiting" : r && !r.ok ? "broken" : e.passed ? "done" : "failed";
        const note = { waiting: stoppedAt !== -1 && i > stoppedAt ? "Not reached" : "Waiting", done: `Grade ${e?.grade}, ${e?.quantityKg} kg`, failed: "Failed a check", broken: "Record altered" }[state];
        return (
          <li key={s.key} className={`seam-stage is-${state}`}>
            <span className="seam-num">{i + 1}</span>
            <span className="seam-label">{s.label}</span>
            <span className="seam-note">{note}</span>
          </li>
        );
      })}
    </ol>
  );
}

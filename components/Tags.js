// Status tags: plain sentence-case text, colour carries the meaning.
const BATCH = { in_progress: ["In progress", "neutral"], blocked: ["Blocked", "bad"], complete: ["Complete", "good"] };

export function StatusTag({ status }) {
  const [text, tone] = BATCH[status] || [status, "neutral"];
  return <span className={`tag tag-${tone}`}>{text}</span>;
}

export function ResultTag({ passed }) {
  return <span className={`tag tag-${passed ? "good" : "bad"}`}>{passed ? "Passed" : "Failed"}</span>;
}

export function scoreTone(score) {
  if (!score) return "neutral";
  return score.score >= 90 ? "good" : score.score >= 70 ? "warn" : "bad";
}

export function ScoreTag({ score }) {
  if (!score) return <span className="tag tag-neutral">No score yet</span>;
  return <span className={`tag tag-${scoreTone(score)}`}>Honesty {score.score}%</span>;
}

export function StatusBadge({ status }) {
  const map = { in_progress: ["In progress", "blue"], blocked: ["Blocked", "red"], complete: ["Complete", "green"] };
  const [text, color] = map[status] || [status, "gray"];
  return <span className={`badge ${color}`}>{text}</span>;
}
export function ScoreBadge({ score }) {
  if (!score) return <span className="badge gray">No entries yet</span>;
  const color = score.score >= 90 ? "green" : score.score >= 70 ? "amber" : "red";
  return <span className={`badge ${color}`}>Honesty {score.score}%</span>;
}

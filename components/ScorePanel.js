import { scoreTone } from "./Tags";

export default function ScorePanel({ score }) {
  if (!score) return <p className="muted">This actor hasn't recorded any entries yet, so there's no score.</p>;
  return (
    <div className="score">
      <div className={`score-figure tone-${scoreTone(score)}`}>
        <span className="score-num">{score.score}</span><span className="score-pct">%</span>
      </div>
      <div className="score-detail">
        <div className="meter" role="img" aria-label={`${score.passed} of ${score.total} entries passed`}>
          <span style={{ width: `${score.score}%` }} />
        </div>
        <p><strong>{score.passed}</strong> of <strong>{score.total}</strong> entries passed every check. {score.failed > 0 ? `${score.failed} failed.` : "None failed."}</p>
        <p className="muted small">The score is the share of an actor's entries that passed every quality check.</p>
      </div>
    </div>
  );
}

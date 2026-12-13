// Shown at once while a page's data loads, so a click never looks unanswered.
export default function PageSkeleton({ label = "Loading", cards = 3, table = true }) {
  return (
    <div className="page skeleton" aria-busy="true" aria-live="polite">
      <span className="sr-only">{label}</span>
      <header className="page-head">
        <div><div className="sk sk-line" style={{ width: 160 }} /><div className="sk sk-title" /><div className="sk sk-line" style={{ width: 360 }} /></div>
      </header>
      <section className={cards === 2 ? "grid-score" : "grid-3"}>
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="card">
            <div className="sk sk-line" style={{ width: "45%" }} />
            <div className="sk-row"><div className="sk sk-ring" /><div style={{ flex: 1 }}><div className="sk sk-line" /><div className="sk sk-line" style={{ width: "70%" }} /></div></div>
          </div>
        ))}
      </section>
      {table && (
        <section className="card">
          <div className="sk sk-line" style={{ width: 180 }} />
          {Array.from({ length: 4 }, (_, i) => <div key={i} className="sk sk-row-line" />)}
        </section>
      )}
    </div>
  );
}

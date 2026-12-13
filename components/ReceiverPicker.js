"use client";
import { useId, useMemo, useRef, useState } from "react";
import { searchReceivers } from "@/lib/receivers";

const TONE = { "Highly Reliable": "good", Consistent: "warn", "Needs Review": "bad", "No score yet": "neutral" };
const when = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

// "Send to" as a searchable list (WAI-ARIA combobox) of verified accounts only.
// Recent partners come first, then accounts by reliability score.
export default function ReceiverPicker({ receivers, value, onChange, roleLabel }) {
  const id = useId();
  const listId = `${id}-list`;
  const input = useRef(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected = receivers.find((r) => r.actorId === value) || null;
  const result = useMemo(() => searchReceivers(receivers, query), [receivers, query]);
  const flat = result.groups.flatMap((g) => g.items);
  const article = /^[aeiou]/i.test(roleLabel) ? "an" : "a";

  function pick(r) {
    onChange(r.actorId);
    setQuery("");
    setOpen(false);
  }
  function onKey(e) {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(flat.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter" && open && flat[active]) { e.preventDefault(); pick(flat[active]); }
    else if (e.key === "Escape") setOpen(false);
  }

  if (!receivers.length) {
    return <label className="field-wide">Send to<input disabled placeholder={`No verified ${roleLabel} accounts yet`} /></label>;
  }

  return (
    <div className="field-wide picker" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <label htmlFor={`${id}-input`}>Send to</label>
      {selected && !open ? (
        <button type="button" className="picker-chosen" onClick={() => { setOpen(true); setActive(0); setTimeout(() => input.current?.focus(), 0); }} aria-label={`Send to ${selected.name}. Change`}>
          <span><strong>{selected.name}</strong> <span className="muted mono small">{selected.actorId}</span></span>
          <span className="picker-meta">
            {selected.score != null && <span className={`tone-${TONE[selected.band]}`}>{selected.score}, {selected.band}</span>}
            <span className="picker-change">Change</span>
          </span>
        </button>
      ) : (
        <input id={`${id}-input`} ref={input} role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={open && flat[active] ? `${id}-opt-${flat[active].actorId}` : undefined}
          placeholder={`Search ${receivers.length} verified ${roleLabel} accounts by name or ID`} value={query} autoComplete="off"
          onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }} onFocus={() => setOpen(true)} onKeyDown={onKey} />
      )}

      {open && (
        <div className="picker-pop">
          <ul id={listId} role="listbox" aria-label={`${roleLabel} accounts`}>
            {result.groups.map((g) => (
              <li key={g.label} role="presentation">
                <div className="picker-group" aria-hidden="true">{g.label}</div>
                <ul role="group" aria-label={g.label}>
                  {g.items.map((r) => {
                    const i = flat.indexOf(r);
                    return (
                      <li key={r.actorId} id={`${id}-opt-${r.actorId}`} role="option" aria-selected={r.actorId === value}
                        className={`picker-opt ${i === active ? "is-active" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r)} onMouseEnter={() => setActive(i)}>
                        <div className="picker-opt-main">
                          <span className="picker-name">{r.name}</span>
                          <span className="muted small"><span className="mono">{r.actorId}</span>{r.lastSentAt ? `, ${r.lotsSent} ${r.lotsSent === 1 ? "lot" : "lots"} sent, last ${when(r.lastSentAt)}` : ""}</span>
                        </div>
                        <div className="picker-opt-side">
                          {r.score == null ? <span className="muted small">No score yet</span> : (
                            <>
                              <span className="picker-score">{r.score}</span>
                              <span className={`small tone-${TONE[r.band]}`}>{r.band}</span>
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
            {flat.length === 0 && <li role="presentation" className="picker-empty">No verified {roleLabel} matches "{query}".</li>}
          </ul>
          <div className="picker-foot">
            <span className="muted small">
              {result.total > result.shown ? `Showing ${result.shown} of ${result.total}. Type to narrow the list.` : `${result.total} ${result.total === 1 ? "account" : "accounts"}`}
            </span>
          </div>
        </div>
      )}

    </div>
  );
}

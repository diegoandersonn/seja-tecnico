"use client";

import { useState } from "react";
import { POSITION_LABEL, type Position } from "@seja/engine";
import { ovrClass } from "./format";

export interface SubPlayer {
  id: string;
  name: string;
  position: Position;
  slot: Position;
  energy: number;
  ovr: (slot: Position) => number;
}

/** Substituição em dois toques: quem sai e, entre os reservas da posição, quem entra. */
export default function SubPicker({ onField, bench, disabled, onSub }: { onField: SubPlayer[]; bench: SubPlayer[]; disabled?: boolean; onSub: (outId: string, inId: string) => void }) {
  const [outId, setOutId] = useState("");
  const out = onField.find((p) => p.id === outId);
  const candidates = out
    ? [...bench].sort((a, b) => Number(b.position === out.slot) - Number(a.position === out.slot) || b.ovr(out.slot) - a.ovr(out.slot))
    : [];

  return (
    <div className="sub-picker">
      <span className="muted small">{out ? `Quem entra no lugar de ${out.name}?` : "Substituição: toque em quem sai"}</span>
      <div className="sub-field">
        {onField.map((p) => (
          <button key={p.id} className={`chip ${p.id === outId ? "active" : ""}`} disabled={disabled} onClick={() => setOutId(p.id === outId ? "" : p.id)}>
            <b>{POSITION_LABEL[p.slot]}</b> {p.name} <span className="muted">{Math.round(p.energy)}%</span>
          </button>
        ))}
      </div>
      {out && (
        <div className="tb-cands">
          {candidates.map((p) => (
            <button
              key={p.id}
              className="tb-cand"
              onClick={() => {
                onSub(out.id, p.id);
                setOutId("");
              }}
            >
              <span className={ovrClass(p.ovr(out.slot))}>{p.ovr(out.slot)}</span>
              <span className="tb-cand-name">{p.name}</span>
              <span className="muted small">{POSITION_LABEL[p.position]}</span>
              <span className="muted small">{Math.round(p.energy)}%</span>
            </button>
          ))}
          {!candidates.length && <p className="muted small">Nenhum reserva disponível.</p>}
        </div>
      )}
    </div>
  );
}

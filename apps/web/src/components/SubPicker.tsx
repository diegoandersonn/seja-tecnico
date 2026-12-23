"use client";

import { useState } from "react";
import { POSITION_LABEL, type Position } from "@seja/engine";
import { formationBases } from "./pitchSim";

export interface SubPlayer {
  id: string;
  name: string;
  position: Position;
  slot: Position;
  /** Índice imutável da vaga tática ocupada pelo jogador. */
  slotIndex: number;
  number?: number;
  energy: number;
  ovr: (slot: Position) => number;
}

/** Substituição em dois toques: quem sai e, entre os reservas da posição, quem entra. */
export default function SubPicker({ formation, onField, bench, disabled, onSub }: { formation: string; onField: SubPlayer[]; bench: SubPlayer[]; disabled?: boolean; onSub: (outId: string, inId: string) => void }) {
  const [outId, setOutId] = useState("");
  const out = onField.find((p) => p.id === outId);
  const positions = formationBases(formation);

  return (
    <div className="sub-picker">
      <span className="muted small">{out ? `Quem entra no lugar de ${out.name}?` : "Substituição: toque em quem sai"}</span>
      <div className="sub-field sub-pitch">
        <div className="sub-pitch-lines" />
        {onField.map((p) => {
          const position = positions[p.slotIndex];
          if (!position) return null;
          return (
          <button
            key={p.id}
            className={`sub-pitch-player ${p.id === outId ? "selected" : ""}`}
            disabled={disabled}
            style={{ left: `${(position.y / 68) * 100}%`, top: `${Math.max(9, Math.min(91, 100 - Math.min(92, (position.x / 76) * 100) - 4))}%` }}
            title={`${p.name} · ${POSITION_LABEL[p.slot]} · condição ${Math.round(p.energy)}%`}
            aria-pressed={p.id === outId}
            onClick={() => setOutId(p.id === outId ? "" : p.id)}
          >
            {p.number !== undefined && <span className="sub-pitch-shirt" aria-hidden="true">{p.number}</span>}
            <span className="sub-pitch-pos">{POSITION_LABEL[p.slot]}</span>
            <span className="sub-pitch-name">{p.name.split(" ").at(-1)}</span>
            <span className="sub-pitch-stats"><b>{p.ovr(p.slot)}</b><span>{Math.round(p.energy)}%</span></span>
            <span className="sub-pitch-energy"><span style={{ width: `${p.energy}%` }} /></span>
          </button>
          );
        })}
      </div>
      <div className="sub-bench">
        <div className="sub-bench-head">
          <b>Banco de reservas ({bench.length})</b>
          <span className="muted small">{out ? `Escolha quem entra no lugar de ${out.name}` : "Selecione primeiro quem sai"}</span>
        </div>
        <div className="sub-bench-list">
          {bench.map((p) => (
            <button
              key={p.id}
              className={`sub-bench-player${out && p.position === out.slot ? " ideal" : ""}`}
              disabled={!out || disabled}
              title={`${p.name} · ${POSITION_LABEL[p.position]} · overall ${p.ovr(out?.slot ?? p.position)} · condição ${Math.round(p.energy)}%`}
              onClick={() => {
                if (!out) return;
                onSub(out.id, p.id);
                setOutId("");
              }}
            >
              {p.number !== undefined && <span className="sub-bench-shirt">{p.number}</span>}
              <span className="sub-bench-name">{p.name}</span>
              <span className="sub-bench-meta">{POSITION_LABEL[p.position]} · OVR {p.ovr(out?.slot ?? p.position)} · {Math.round(p.energy)}%</span>
            </button>
          ))}
          {!bench.length && <p className="muted small">Nenhum reserva disponível.</p>}
        </div>
      </div>
    </div>
  );
}

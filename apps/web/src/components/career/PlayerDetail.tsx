"use client";

import { useEffect } from "react";
import { EXTRA_LABEL, POSITION_LABEL, attrValue, overall, overallAt, type AttributeKey, type Player, type Position } from "@seja/engine";
import { playerValue } from "@seja/engine/career";
import { cardsOf, type SquadStatus } from "@seja/engine/season";
import type { WorldCareer } from "@seja/engine/world/types";
import { WORLD } from "@seja/data";
import { ovrClass } from "../format";
import Crest from "./Crest";

interface Props {
  player: Player;
  clubId: string;
  career: WorldCareer;
  status?: SquadStatus;
  onClose: () => void;
  actions?: React.ReactNode;
}

const MAIN: [AttributeKey, string][] = [
  ["pace", "Velocidade"],
  ["shooting", "Finalização"],
  ["passing", "Passe"],
  ["dribbling", "Drible"],
  ["defending", "Defesa"],
  ["physical", "Físico"],
  ["stamina", "Resistência"],
  ["goalkeeping", "Goleiro"],
];
const EXTRA: [AttributeKey, string][] = [
  ["heading", "Cabeceio"],
  ["longShots", "Chute de fora"],
  ["vision", "Visão de jogo"],
  ["aggression", "Agressividade"],
  ["leadership", "Liderança"],
];
const POSITIONS: Position[] = ["GK", "RB", "CB", "LB", "CDM", "CM", "CAM", "RM", "LM", "RW", "LW", "ST"];

const barColor = (v: number) => (v >= 80 ? "#34d399" : v >= 70 ? "#a3e635" : v >= 60 ? "#facc15" : "#f87171");

function formLabel(f?: number) {
  if (f === undefined) return "—";
  if (f >= 0.8) return "⬆ Ótima fase";
  if (f >= 0.25) return "↗ Boa fase";
  if (f <= -0.8) return "⬇ Má fase";
  if (f <= -0.25) return "↘ Em baixa";
  return "→ Regular";
}

export default function PlayerDetail({ player: p, clubId, career, status, onClose, actions }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const ovr = overall(p);
  const base = career.ovrBase?.[p.id];
  const potential = Math.max(ovr, p.potential ?? ovr);
  const ceiling = career.potentialProfiles?.[p.id]?.ceiling;
  const club = WORLD.clubs[clubId];
  const cards = cardsOf(status, p.id);
  const compName = (id: string) => career.comps.find((x) => x.id === id)?.def.short ?? id;

  // estatísticas da temporada por competição
  const rows = career.comps
    .map((c) => ({ comp: c.def.short, s: c.stats[p.id] }))
    .filter((x) => x.s && x.s[2] > 0);
  const total = rows.reduce((a, x) => [a[0] + x.s[0], a[1] + x.s[1], a[2] + x.s[2], a[3] + x.s[3]], [0, 0, 0, 0]);

  // melhores posições para o jogador
  const best = POSITIONS.map((pos) => ({ pos, v: overallAt(p, pos) }))
    .sort((a, b) => b.v - a.v)
    .slice(0, 4);

  const bar = (key: AttributeKey, label: string) => {
    const v = attrValue(p, key);
    if (key === "goalkeeping" && p.position !== "GK" && v < 30) return null;
    return (
      <div key={key} className="pd-attr">
        <span>{label}</span>
        <div className="pd-bar"><div style={{ width: `${v}%`, background: barColor(v) }} /></div>
        <b style={{ color: barColor(v) }}>{v}</b>
      </div>
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={p.name}>
        <div className="pd-head" style={{ ["--club" as string]: club?.colors.primary ?? "#334155" }}>
          <div className="pd-number">{p.number}</div>
          <div className="pd-title">
            <h2>{p.name}</h2>
            <div className="pd-sub">
              <Crest id={clubId} size="xs" /> {club?.name} · {POSITION_LABEL[p.position]} · {p.age} anos
              {p.birthDate && <span className="muted"> · nascido em {p.birthDate.split("-").reverse().join("/")}</span>}
            </div>
          </div>
          <div className="pd-ovr">
            <span className={ovrClass(ovr)}>{ovr}</span>
            <small>OVR</small>
          </div>
          <div className="pd-ovr">
            <span className="ovr ovr-silver" style={{ opacity: 0.85 }}>{potential}</span>
            <small>{ceiling && ceiling > potential ? `POT ${potential}–${ceiling}` : "POT"}</small>
          </div>
          <button className="btn-link pd-close" onClick={onClose} aria-label="Fechar">✕</button>
        </div>

        <div className="pd-body">
          <div className="pd-col">
            <h4>Atributos</h4>
            {MAIN.map(([k, l]) => bar(k, l))}
            <h4 style={{ marginTop: 14 }}>Atributos secundários</h4>
            {EXTRA.map(([k, l]) => bar(k, l))}
            <div className="pd-attr">
              <span>Pé fraco</span>
              <span>{"★".repeat(attrValue(p, "weakFoot"))}<span className="muted">{"★".repeat(5 - attrValue(p, "weakFoot"))}</span></span>
              <span />
            </div>
          </div>

          <div className="pd-col">
            <h4>Situação</h4>
            <div className="pd-grid">
              <div><span>Valor de mercado</span><b>{playerValue(p).toFixed(1)} mi</b></div>
              <div><span>Condição física</span><b>{Math.round(status?.condition[p.id] ?? 100)}%</b></div>
              <div><span>Forma</span><b>{formLabel(career.form?.[p.id])}</b></div>
              <div><span>Na temporada</span><b>{base !== undefined && base !== ovr ? `${ovr > base ? "+" : ""}${ovr - base} (${base} → ${ovr})` : "sem variação"}</b></div>
              <div><span>Lesão</span><b>{status?.injured[p.id] ? `🚑 ${status.injured[p.id]} jogo(s)` : "—"}</b></div>
              <div><span>Suspensão</span><b>{cards.suspended.length ? cards.suspended.map((x) => compName(x.comp)).join(", ") : "—"}</b></div>
              <div><span>Amarelos</span><b>{cards.yellows.length ? cards.yellows.map((x) => `${x.n} (${compName(x.comp)})`).join(", ") : "—"}</b></div>
              <div><span>Ritmo de declínio</span><b>{(p.age ?? 0) >= 29 ? (p.durability ?? 1) <= 0.8 ? "lento" : (p.durability ?? 1) >= 1.15 ? "rápido" : "normal" : "—"}</b></div>
            </div>

            <h4 style={{ marginTop: 14 }}>Melhores posições</h4>
            <div className="chips">
              {best.map((b) => (
                <span key={b.pos} className={`chip ${b.pos === p.position ? "active" : ""}`}>
                  {POSITION_LABEL[b.pos]} <b>{b.v}</b>
                </span>
              ))}
            </div>

            <h4 style={{ marginTop: 6 }}>Temporada {career.year}</h4>
            {rows.length ? (
              <table className="data">
                <thead><tr><th>Competição</th><th>J</th><th>G</th><th>A</th><th>Nota</th></tr></thead>
                <tbody>
                  {rows.map((x) => (
                    <tr key={x.comp}>
                      <td>{x.comp}</td><td>{x.s[2]}</td><td>{x.s[0]}</td><td>{x.s[1]}</td><td>{(x.s[3] / x.s[2]).toFixed(2)}</td>
                    </tr>
                  ))}
                  <tr className="mine">
                    <td><b>Total</b></td><td><b>{total[2]}</b></td><td><b>{total[0]}</b></td><td><b>{total[1]}</b></td><td><b>{(total[3] / Math.max(1, total[2])).toFixed(2)}</b></td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <p className="muted">Ainda não jogou nesta temporada.</p>
            )}
            {actions && <div className="controls" style={{ marginTop: 14 }}>{actions}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

export { EXTRA_LABEL };

"use client";

import { useState, type ReactNode } from "react";
import { FORMATIONS, FORMATION_HINT, MENTALITY_LABEL, POSITION_LABEL, autoLineup, overallAt, teamOverall, type Player, type Position, type Tactics, type TeamData } from "@seja/engine";
import { ovrClass } from "./format";

const ROW_Y: Record<Position, number> = { GK: 91, CB: 74, RB: 70, LB: 70, CDM: 60, CM: 49, RM: 44, LM: 44, CAM: 34, RW: 21, LW: 21, ST: 13 };
const SIDE_X: Partial<Record<Position, number>> = { RB: 86, RM: 86, RW: 82, LB: 14, LM: 14, LW: 18 };

/** Coordenadas (%) de cada posição da formação no campo, com o próprio gol embaixo. */
function slotCoords(slots: Position[]) {
  const centrals = new Map<Position, number[]>();
  slots.forEach((s, i) => SIDE_X[s] === undefined && centrals.set(s, [...(centrals.get(s) ?? []), i]));
  return slots.map((s, i) => {
    const side = SIDE_X[s];
    if (side !== undefined) return { x: side, y: ROW_Y[s] };
    const group = centrals.get(s)!;
    const k = group.indexOf(i);
    const spread = group.length === 1 ? 0 : Math.min(60, 22 * (group.length - 1));
    // a formação lista da direita para a esquerda; o campo é visto de baixo
    const x = group.length === 1 ? 50 : 50 + spread / 2 - (spread * k) / (group.length - 1);
    return { x, y: ROW_Y[s] };
  });
}

const surname = (name: string) => {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 && parts[parts.length - 1].length > 2 ? parts[parts.length - 1] : name;
};

const STYLES: [NonNullable<Tactics["style"]>, string, Partial<Tactics>][] = [
  ["balanced", "Equilibrado", {}],
  ["tiki-taka", "Tiki-taka", { passingStyle: "short", tempo: 3, pressing: 4 }],
  ["counter", "Contra-ataque", { passingStyle: "direct", defensiveLine: "low", tempo: 4, mentality: -1 }],
  ["long-ball", "Bola longa", { passingStyle: "direct", width: "wide" }],
  ["gegenpress", "Gegenpress", { pressing: 5, defensiveLine: "high", tempo: 4 }],
];

const baseOf = (formation: string) => formation.split(" ")[0];
const BASES = [...new Set(Object.keys(FORMATIONS).map(baseOf))];

type Pick = { slot: number } | { bench: string } | null;

export interface LineupPlan {
  tactics: Tactics;
  lineup: string[];
}

interface Props {
  team: TeamData;
  tactics: Tactics;
  lineup: string[];
  onChange: (plan: LineupPlan) => void;
  /** lesionados e suspensos */
  out?: Set<string>;
  /** condição física (0–100) */
  condition?: (id: string) => number;
  /** à direita do título "Tática" (ex.: "só para este jogo") */
  tacticsNote?: ReactNode;
  /** cards extras na coluna lateral */
  side?: ReactNode;
}

/** Campo com a escalação (clique para trocar), tática e banco. */
export default function LineupBoard({ team, tactics, lineup, onChange, out = new Set(), condition, tacticsNote, side }: Props) {
  const [pick, setPick] = useState<Pick>(null);
  const slots = FORMATIONS[tactics.formation];
  const coords = slotCoords(slots);
  const byId = new Map(team.players.map((p) => [p.id, p]));
  const cond = (id: string) => Math.round(condition?.(id) ?? 100);
  const bench = team.players.filter((p) => !lineup.includes(p.id)).sort((a, b) => overallAt(b) - overallAt(a));
  const full = { ...team, tactics, lineup };
  const ovr = teamOverall(full, tactics, lineup);
  const variants = Object.keys(FORMATIONS).filter((k) => baseOf(k) === baseOf(tactics.formation));

  const setTactics = (patch: Partial<Tactics>) => {
    const next = { ...tactics, ...patch };
    const nextLineup = patch.formation && patch.formation !== tactics.formation ? autoLineup(full, next.formation, [...out]) : lineup;
    onChange({ tactics: next, lineup: nextLineup });
  };
  const setLineup = (next: string[]) => onChange({ tactics, lineup: next });

  const clickSlot = (i: number) => {
    if (!pick) return setPick({ slot: i });
    const next = [...lineup];
    if ("slot" in pick) {
      if (pick.slot !== i) [next[pick.slot], next[i]] = [next[i], next[pick.slot]];
    } else next[i] = pick.bench;
    setLineup(next);
    setPick(null);
  };
  const clickBench = (id: string) => {
    if (pick && "slot" in pick) {
      const next = [...lineup];
      next[pick.slot] = id;
      setLineup(next);
      return setPick(null);
    }
    setPick(pick && "bench" in pick && pick.bench === id ? null : { bench: id });
  };

  const picked = pick && "slot" in pick ? pick.slot : null;
  const candidates =
    picked === null
      ? []
      : team.players
          .filter((p) => p.id !== lineup[picked] && !out.has(p.id))
          .sort((a, b) => Number(b.position === slots[picked]) - Number(a.position === slots[picked]) || overallAt(b, slots[picked]) - overallAt(a, slots[picked]));
  const choose = (id: string) => {
    if (picked === null) return;
    const next = [...lineup];
    const from = next.indexOf(id);
    if (from >= 0) next[from] = next[picked];
    next[picked] = id;
    setLineup(next);
    setPick(null);
  };

  const problems = lineup.filter((id) => out.has(id)).map((id) => byId.get(id)?.name);
  const tired = condition ? lineup.filter((id) => !out.has(id) && cond(id) < 72).map((id) => byId.get(id)?.name) : [];

  return (
    <div className="pm-grid" style={{ ["--club" as string]: team.colors.primary }}>
        <div className="card pm-pitch-card">
          <div className="card-title">
            <h3>Escalação</h3>
            <span className="muted small">{pick ? "Agora clique onde ele deve entrar" : "Clique em um jogador e depois em outro para trocar"}</span>
            <span className={ovrClass(ovr)} title="Força do time escalado">{ovr}</span>
          </div>
          <div className="pm-pitch">
            <div className="pm-lines" />
            {slots.map((slot, i) => {
              const p = byId.get(lineup[i]);
              if (!p) return null;
              const o = overallAt(p, slot);
              const selected = pick && "slot" in pick && pick.slot === i;
              const c = cond(p.id);
              return (
                <button
                  key={i}
                  className={`pm-player ${selected ? "selected" : ""} ${out.has(p.id) ? "out" : ""} ${pick ? "target" : ""}`}
                  style={{ left: `${coords[i].x}%`, top: `${coords[i].y}%` }}
                  onClick={() => clickSlot(i)}
                  title={`${p.name} · ${POSITION_LABEL[p.position]} jogando de ${POSITION_LABEL[slot]} · condição ${c}%`}
                >
                  <span className="pm-shirt">{p.number}</span>
                  <span className="pm-name">{surname(p.name)}</span>
                  <span className="pm-tags">
                    <span className={ovrClass(o)}>{o}{p.position !== slot ? "*" : ""}</span>
                    <span className="pm-pos">{POSITION_LABEL[slot]}</span>
                  </span>
                  <span className="pm-energy"><span style={{ width: `${c}%`, background: c > 80 ? "#4ade80" : c > 65 ? "#facc15" : "#f87171" }} /></span>
                </button>
              );
            })}
          </div>
          {picked !== null && (
            <div className="pm-cands">
              <div className="card-title">
                <h4>Jogadores para {POSITION_LABEL[slots[picked]]}</h4>
                <button className="btn-link small" onClick={() => setPick(null)}>fechar</button>
              </div>
              <div className="tb-cands">
                {candidates.map((p) => (
                  <button key={p.id} className="tb-cand" onClick={() => choose(p.id)}>
                    <span className={ovrClass(overallAt(p, slots[picked]))}>{overallAt(p, slots[picked])}</span>
                    <span className="tb-cand-name">{p.name}</span>
                    <span className="muted small">{POSITION_LABEL[p.position]}{condition ? ` · ${cond(p.id)}%` : ""}</span>
                    <span className="muted small">{lineup.includes(p.id) ? "titular" : "banco"}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {(problems.length > 0 || tired.length > 0) && (
            <div className="pm-warnings">
              {problems.length > 0 && <span className="tag red">🚑 indisponível: {problems.join(", ")} (será substituído)</span>}
              {tired.length > 0 && <span className="tag gold">😮‍💨 cansado: {tired.join(", ")} (pode ser poupado)</span>}
            </div>
          )}
        </div>

        <div className="pm-side">
          <div className="card">
            <div className="card-title">
              <h3>Tática</h3>
              <span className="muted small">{tacticsNote}</span>
              <button className="btn-link small" onClick={() => setLineup(autoLineup(full, tactics.formation, [...out]))}>auto-escalar</button>
            </div>
            <h4>Formação</h4>
            <div className="chips">
              {BASES.map((b) => (
                <button key={b} className={`chip ${baseOf(tactics.formation) === b ? "active" : ""}`} onClick={() => baseOf(tactics.formation) !== b && setTactics({ formation: b })}>{b}</button>
              ))}
            </div>
            {variants.length > 1 && (
              <div className="chips pm-variants">
                {variants.map((v) => (
                  <button key={v} className={`chip ${tactics.formation === v ? "active" : ""}`} onClick={() => setTactics({ formation: v })} title={FORMATION_HINT[v]}>
                    {v === baseOf(v) ? "padrão" : v.slice(baseOf(v).length + 1)}
                  </button>
                ))}
              </div>
            )}
            {FORMATION_HINT[tactics.formation] && <p className="muted small">{FORMATION_HINT[tactics.formation]}</p>}
            <h4>Mentalidade</h4>
            <div className="segmented pm-seg">
              {[-2, -1, 0, 1, 2].map((m) => (
                <button key={m} className={tactics.mentality === m ? "active" : ""} onClick={() => setTactics({ mentality: m as Tactics["mentality"] })}>{MENTALITY_LABEL[m]}</button>
              ))}
            </div>
            <h4>Estilo</h4>
            <div className="chips">
              {STYLES.map(([k, label, preset]) => (
                <button key={k} className={`chip ${(tactics.style ?? "balanced") === k ? "active" : ""}`} onClick={() => setTactics({ ...preset, style: k })}>{label}</button>
              ))}
            </div>
            <div className="pm-sliders">
              <label>Pressão <b>{tactics.pressing}</b><input type="range" min={1} max={5} value={tactics.pressing} onChange={(e) => setTactics({ pressing: Number(e.target.value) })} /></label>
              <label>Ritmo <b>{tactics.tempo}</b><input type="range" min={1} max={5} value={tactics.tempo} onChange={(e) => setTactics({ tempo: Number(e.target.value) })} /></label>
            </div>
            <div className="pm-selects">
              <label>Linha
                <select value={tactics.defensiveLine} onChange={(e) => setTactics({ defensiveLine: e.target.value as Tactics["defensiveLine"] })}>
                  <option value="low">Baixa</option><option value="medium">Média</option><option value="high">Alta</option>
                </select>
              </label>
              <label>Amplitude
                <select value={tactics.width} onChange={(e) => setTactics({ width: e.target.value as Tactics["width"] })}>
                  <option value="narrow">Fechada</option><option value="normal">Normal</option><option value="wide">Aberta</option>
                </select>
              </label>
              <label>Passe
                <select value={tactics.passingStyle} onChange={(e) => setTactics({ passingStyle: e.target.value as Tactics["passingStyle"] })}>
                  <option value="short">Curto</option><option value="mixed">Misto</option><option value="direct">Direto</option>
                </select>
              </label>
            </div>
          </div>

          <div className="card">
            <h3>Banco</h3>
            <div className="pm-bench">
              {bench.map((p: Player) => {
                const selected = pick && "bench" in pick && pick.bench === p.id;
                return (
                  <button key={p.id} className={`pm-bench-row ${selected ? "selected" : ""} ${out.has(p.id) ? "out" : ""}`} onClick={() => clickBench(p.id)} disabled={out.has(p.id)}>
                    <span className="muted">{p.number}</span>
                    <span className="pm-bench-name">{p.name}</span>
                    <span className="muted small">{POSITION_LABEL[p.position]}</span>
                    <span className={ovrClass(overallAt(p))}>{overallAt(p)}</span>
                    <span className="small muted">{out.has(p.id) ? "🚑" : condition ? `${cond(p.id)}%` : ""}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {side}
        </div>
      </div>
  );
}

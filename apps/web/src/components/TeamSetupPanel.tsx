"use client";

import {
  FORMATIONS,
  MENTALITY_LABEL,
  POSITION_LABEL,
  autoLineup,
  overallAt,
  teamOverall,
  type MatchSetup,
  type Tactics,
} from "@seja/engine";
import { ovrClass } from "./format";

/** Estilos ajustam também os controles táticos relacionados. */
function stylePreset(style: NonNullable<Tactics["style"]>): Partial<Tactics> {
  switch (style) {
    case "tiki-taka":
      return { style, passingStyle: "short", tempo: 3, pressing: 4 };
    case "counter":
      return { style, passingStyle: "direct", defensiveLine: "low", tempo: 4, mentality: -1 };
    case "long-ball":
      return { style, passingStyle: "direct", width: "wide" };
    case "gegenpress":
      return { style, pressing: 5, defensiveLine: "high", tempo: 4 };
    default:
      return { style };
  }
}

interface Props {
  setup: MatchSetup;
  onChange: (setup: MatchSetup) => void;
  /** Jogadores lesionados ou suspensos (carreira). */
  unavailable?: Set<string>;
  /** Tática e escalação lado a lado (telas largas). */
  wide?: boolean;
}

export default function TeamSetupPanel({ setup, onChange, unavailable, wide }: Props) {
  const { team, tactics, lineup } = setup;
  const slots = FORMATIONS[tactics.formation];
  const byId = new Map(team.players.map((p) => [p.id, p]));
  const benchPlayers = team.players.filter((p) => !lineup.includes(p.id));

  const setTactics = (patch: Partial<Tactics>) => {
    const next = { ...tactics, ...patch };
    const nextLineup = patch.formation && patch.formation !== tactics.formation ? autoLineup(team, next.formation) : lineup;
    onChange({ ...setup, tactics: next, lineup: nextLineup });
  };

  const setSlot = (idx: number, playerId: string) => {
    const next = [...lineup];
    const existing = next.indexOf(playerId);
    if (existing >= 0) next[existing] = next[idx];
    next[idx] = playerId;
    onChange({ ...setup, lineup: next });
  };

  return (
    <div className={`card setup ${wide ? "setup-wide" : ""}`} style={{ borderTopColor: team.colors.primary }}>
      <div className="setup-head">
        <h3>{team.name}</h3>
        <span className={ovrClass(teamOverall(team, tactics, lineup))}>{teamOverall(team, tactics, lineup)}</span>
      </div>

      <div className="setup-body">
      <div className="tactics-grid">
        <label>
          Formação
          <select value={tactics.formation} onChange={(e) => setTactics({ formation: e.target.value })}>
            {Object.keys(FORMATIONS).map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label>
          Mentalidade
          <select
            value={tactics.mentality}
            onChange={(e) => setTactics({ mentality: Number(e.target.value) as Tactics["mentality"] })}
          >
            {[-2, -1, 0, 1, 2].map((m) => (
              <option key={m} value={m}>
                {MENTALITY_LABEL[m]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Pressão: {tactics.pressing}
          <input type="range" min={1} max={5} value={tactics.pressing} onChange={(e) => setTactics({ pressing: Number(e.target.value) })} />
        </label>
        <label>
          Ritmo: {tactics.tempo}
          <input type="range" min={1} max={5} value={tactics.tempo} onChange={(e) => setTactics({ tempo: Number(e.target.value) })} />
        </label>
        <label>
          Amplitude
          <select value={tactics.width} onChange={(e) => setTactics({ width: e.target.value as Tactics["width"] })}>
            <option value="narrow">Fechada</option>
            <option value="normal">Normal</option>
            <option value="wide">Aberta</option>
          </select>
        </label>
        <label>
          Passe
          <select value={tactics.passingStyle} onChange={(e) => setTactics({ passingStyle: e.target.value as Tactics["passingStyle"] })}>
            <option value="short">Curto</option>
            <option value="mixed">Misto</option>
            <option value="direct">Direto</option>
          </select>
        </label>
        <label>
          Linha defensiva
          <select value={tactics.defensiveLine} onChange={(e) => setTactics({ defensiveLine: e.target.value as Tactics["defensiveLine"] })}>
            <option value="low">Baixa</option>
            <option value="medium">Média</option>
            <option value="high">Alta</option>
          </select>
        </label>
        <label>
          Estilo
          <select value={tactics.style ?? "balanced"} onChange={(e) => setTactics(stylePreset(e.target.value as NonNullable<Tactics["style"]>))}>
            <option value="balanced">Equilibrado</option>
            <option value="tiki-taka">Tiki-taka</option>
            <option value="counter">Contra-ataque</option>
            <option value="long-ball">Bola longa</option>
            <option value="gegenpress">Gegenpress</option>
          </select>
        </label>
        <label>
          Marcação
          <select value={tactics.marking ?? "zonal"} onChange={(e) => setTactics({ marking: e.target.value as Tactics["marking"] })}>
            <option value="zonal">Por zona</option>
            <option value="man">Individual</option>
          </select>
        </label>
        <label className="inline-check">
          <input type="checkbox" checked={!!tactics.offsideTrap} onChange={(e) => setTactics({ offsideTrap: e.target.checked })} /> Linha de impedimento
        </label>
        <label>
          Entrosamento: {team.chemistry ?? 70}
          <input type="range" min={30} max={100} value={team.chemistry ?? 70} onChange={(e) => onChange({ ...setup, team: { ...team, chemistry: Number(e.target.value) } })} />
        </label>
        {(["penalty", "freeKick", "corner"] as const).map((k) => (
          <label key={k}>
            {{ penalty: "Pênaltis", freeKick: "Faltas", corner: "Escanteios" }[k]}
            <select
              value={team.setPieces?.[k] ?? ""}
              onChange={(e) => onChange({ ...setup, team: { ...team, setPieces: { ...team.setPieces, [k]: e.target.value || undefined } } })}
            >
              <option value="">Automático</option>
              {lineup.map((id) => byId.get(id)).filter(Boolean).map((p) => (
                <option key={p!.id} value={p!.id}>{p!.name}</option>
              ))}
            </select>
          </label>
        ))}
        <button className="btn-secondary" onClick={() => onChange({ ...setup, lineup: autoLineup(team, tactics.formation) })}>
          Auto-escalar
        </button>
      </div>

      <div className="lineup-col">
      <table className="lineup">
        <tbody>
          {slots.map((slot, i) => {
            const p = byId.get(lineup[i]);
            const ovr = p ? overallAt(p, slot) : 0;
            const improvised = p && p.position !== slot;
            return (
              <tr key={i}>
                <td className="pos">{POSITION_LABEL[slot]}</td>
                <td>
                  <select value={lineup[i]} onChange={(e) => setSlot(i, e.target.value)} className={unavailable?.has(lineup[i]) ? "warn" : ""}>
                    {[...team.players]
                      .sort((a, b) => overallAt(b, slot) - overallAt(a, slot))
                      .map((pl) => (
                        <option key={pl.id} value={pl.id}>
                          {overallAt(pl, slot)} · {pl.name} ({POSITION_LABEL[pl.position]}, nº {pl.number}){unavailable?.has(pl.id) ? " – indisponível" : ""}
                        </option>
                      ))}
                  </select>
                </td>
                <td>
                  <span className={ovrClass(ovr)} title={improvised ? "Improvisado: penalidade de posição" : undefined}>
                    {ovr}
                    {improvised ? "*" : ""}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small">
        Banco: {benchPlayers.map((p) => `${p.name} (${POSITION_LABEL[p.position]} ${overallAt(p)})`).join(", ") || "—"}
      </p>
      </div>
      </div>
    </div>
  );
}

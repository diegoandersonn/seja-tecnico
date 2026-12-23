"use client";

import { FORMATIONS, MENTALITY_LABEL, POSITION_LABEL, overallAt } from "@seja/engine";
import { rotatedSetup, unavailable } from "@seja/engine/season";
import { squadOf } from "@seja/engine/world/clubs";
import { avgStrength, compName } from "@seja/engine/world/career";
import { fmtDate } from "@seja/engine/world/dates";
import type { Fixture, WorldCareer } from "@seja/engine/world/types";
import { WORLD } from "@seja/data";
import { ovrClass } from "../format";
import LineupBoard, { type LineupPlan } from "../LineupBoard";
import Crest from "./Crest";

interface Props {
  career: WorldCareer;
  fixture: Fixture;
  phaseName: string;
  /** Tática e escalação só desta partida; null volta para a tática padrão. */
  onChangePlan: (plan: LineupPlan | null) => void;
  onPlay: () => void;
  onSimulate: () => void;
  onBack: () => void;
  onReady?: () => void;
  /** já marcou "pronto" para esta partida: mostra o botão de desfazer */
  ready?: boolean;
  onUnready?: () => void;
}

export default function PreMatch({ career, fixture: f, phaseName, onChangePlan, onPlay, onSimulate, onBack, onReady, ready = false, onUnready }: Props) {
  const me = career.userClubId;
  const oppId = f.home === me ? f.away : f.home;
  const base = squadOf(WORLD, career, me);
  const plan = career.matchPlan?.fixtureId === f.id ? career.matchPlan : undefined;
  const tactics = plan?.tactics ?? base.tactics;
  const lineup = plan?.lineup ?? base.lineup;
  const status = career.status[me];

  const opp = squadOf(WORLD, career, oppId);
  const oppSetup = rotatedSetup({ team: opp, tactics: opp.tactics, lineup: opp.lineup }, career.status[oppId], f.comp);
  const oppById = new Map(oppSetup.team.players.map((p) => [p.id, p]));

  const formOf = (id: string) =>
    career.fixtures
      .filter((x) => x.s && (x.home === id || x.away === id))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 5)
      .map((x) => {
        const [g, c] = x.home === id ? [x.s!.h, x.s!.a] : [x.s!.a, x.s!.h];
        return g > c ? "W" : g < c ? "L" : "D";
      });

  const teamHead = (id: string) => (
    <div className="pm-team">
      <Crest id={id} size="lg" />
      <b>{WORLD.clubs[id]?.name}</b>
      <span className="muted small">força {avgStrength(squadOf(WORLD, career, id)).toFixed(1)}</span>
      <span>{formOf(id).map((r, i) => <span key={i} className={`form form-${r}`}>{{ W: "V", D: "E", L: "D" }[r]}</span>)}</span>
    </div>
  );

  return (
    <div className="prematch" style={{ ["--club" as string]: WORLD.clubs[me]?.colors.primary, ["--opp" as string]: WORLD.clubs[oppId]?.colors.primary }}>
      <div className="pm-hero">
        <div className="pm-meta">
          <span className="comp-badge">{compName(career, f.comp)}</span>
          <span className="muted small">{phaseName} · {fmtDate(f.date)} · {f.home === me ? "em casa" : "fora de casa"}</span>
        </div>
        <div className="pm-versus">
          {teamHead(f.home)}
          <div className="pm-vs">VS</div>
          {teamHead(f.away)}
        </div>
      </div>

      <LineupBoard
        team={base}
        tactics={tactics}
        lineup={lineup}
        onChange={onChangePlan}
        out={unavailable(status, f.comp)}
        condition={(id) => status?.condition[id] ?? 100}
        tacticsNote={
          plan ? (
            <>só para este jogo · <button className="btn-link small" onClick={() => onChangePlan(null)}>voltar ao padrão</button></>
          ) : (
            "padrão do clube"
          )
        }
        side={
          <div className="card">
            <div className="card-title">
              <h3>Provável {WORLD.clubs[oppId]?.shortName}</h3>
              <span className="muted small">{oppSetup.tactics.formation} · {MENTALITY_LABEL[oppSetup.tactics.mentality]}</span>
            </div>
            <div className="pm-opp">
              {oppSetup.lineup.map((id, i) => {
                const p = oppById.get(id);
                if (!p) return null;
                const slot = FORMATIONS[oppSetup.tactics.formation][i];
                return (
                  <div key={id} className="pm-opp-row">
                    <span className="pm-pos">{POSITION_LABEL[slot]}</span>
                    <span>{p.name}</span>
                    <span className={ovrClass(overallAt(p, slot))}>{overallAt(p, slot)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        }
      />

      <div className="pm-actions">
        <button className="btn-secondary" onClick={onBack}>← Voltar</button>
        <div style={{ flex: 1 }} />
        <button className="btn-secondary" onClick={onSimulate}>⚡ Simulação rápida</button>
        {onReady &&
          (ready ? (
            <button className="btn-secondary" onClick={onUnready}>✕ Não estou mais pronto</button>
          ) : (
            <button className="btn-secondary" onClick={onReady}>✓ Estou pronto</button>
          ))}
        <button className="btn-primary pm-play" onClick={onPlay}>▶ Simular apenas</button>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import type { WorldData } from "@seja/engine/world/clubs";
import { squadOf } from "@seja/engine/world/clubs";
import { sortRows } from "@seja/engine/world/competition";
import CompetitionLogo from "./CompetitionLogo";
import Crest from "./Crest";
import { fmtDate } from "@seja/engine/world/dates";
import { BRASILEIRAO_A_ZONES, CHAMPIONS_LEAGUE_ZONES, championsLeagueZone, leagueZone, type LeagueZone } from "./leagueZones";
import type { CompState, Fixture, Row, WorldCareer } from "@seja/engine/world/types";

interface Props {
  world: WorldData;
  career: WorldCareer;
  comp: CompState;
  onOpenFixture: (f: Fixture) => void;
}

export default function CompetitionView({ world, career, comp, onOpenFixture }: Props) {
  const [phaseIdx, setPhaseIdx] = useState(Math.min(comp.phase, comp.phases.length - 1));
  const name = (id: string | null | undefined) => (id ? world.clubs[id]?.name ?? id : "—");
  const short = (id: string) => world.clubs[id]?.shortName ?? id;
  const ph = comp.phases[phaseIdx];
  const def = comp.def.phases[phaseIdx];
  const fixtures = career.fixtures.filter((f) => f.comp === comp.id && f.phase === phaseIdx);
  const rounds = [...new Set(fixtures.map((f) => f.round))].sort((a, b) => a - b);

  // artilharia e assistências
  const playerInfo = new Map<string, { name: string; club: string }>();
  for (const id of new Set(comp.phases.flatMap((p) => p.clubs))) {
    for (const p of squadOf(world, career, id).players) playerInfo.set(p.id, { name: p.name, club: short(id) });
  }
  const stats = Object.entries(comp.stats).map(([id, s]) => ({ id, goals: s[0], assists: s[1], apps: s[2], rating: s[3] / Math.max(1, s[2]), ...(playerInfo.get(id) ?? { name: id, club: "" }) }));
  const scorers = stats.filter((s) => s.goals > 0).sort((a, b) => b.goals - a.goals || b.assists - a.assists).slice(0, 10);
  const assists = stats.filter((s) => s.assists > 0).sort((a, b) => b.assists - a.assists).slice(0, 10);

  const table = (rows: Row[], zoneOf: (pos: number, total: number) => LeagueZone) => {
    const sorted = sortRows(rows);
    return (
      <table className="data league-table">
        <thead>
          <tr><th>#</th><th>Clube</th><th>P</th><th>J</th><th>V</th><th>E</th><th>D</th><th>GP</th><th>GC</th><th>SG</th><th>Últimos</th></tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr key={r.id} className={`${r.id === career.userClubId ? "mine" : ""} ${zoneOf(i + 1, sorted.length)}`}>
              <td>{i + 1}</td>
              <td><span className="club-cell"><Crest id={r.id} size="xs" />{name(r.id)}</span></td>
              <td><b>{r.pts}</b></td>
              <td>{r.p}</td><td>{r.w}</td><td>{r.d}</td><td>{r.l}</td><td>{r.gf}</td><td>{r.ga}</td><td>{r.gf - r.ga}</td>
              <td>{r.form.split("").map((f, j) => <span key={j} className={`form form-${f}`}>{{ W: "V", D: "E", L: "D" }[f as "W"]}</span>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  };
  // só a Série A tem vagas de Libertadores/Sul-Americana; as demais mostram só a linha de corte simples
  const isBrasileiraoA = comp.id === "brasileirao-a" && def.type === "league";
  const isChampionsSwiss = comp.id === "champions-league" && def.type === "swiss";
  const simpleZone = (cutoff: number) => (pos: number): LeagueZone => (pos <= cutoff ? "qualify" : "");

  return (
    <div className="card">
      <div className="setup-head">
        <h3 className="competition-title"><CompetitionLogo id={comp.id} name={comp.def.name} size="lg" />{comp.def.name} {comp.year}</h3>
        {comp.champion && <span>🏆 <b>{name(comp.champion)}</b></span>}
      </div>
      <div className="chips">
        {comp.def.phases.map((p, i) => (
          <button key={i} className={`chip ${i === phaseIdx ? "active" : ""}`} onClick={() => setPhaseIdx(i)} disabled={!comp.phases[i].started}>
            {p.name}
          </button>
        ))}
      </div>

      {!ph.started && <p className="muted">Fase ainda não começou ({fmtDate(def.window[0], false)}).</p>}

      {ph.table &&
        table(
          ph.table,
          isBrasileiraoA
            ? leagueZone
            : isChampionsSwiss
              ? championsLeagueZone
              : simpleZone(def.type === "league" ? def.advance ?? (comp.def.kind === "national-league" ? 6 : 0) : def.type === "swiss" ? def.advanceDirect : 0),
        )}

      {isBrasileiraoA && (
        <div className="table-legend">
          {BRASILEIRAO_A_ZONES.map(({ zone, label, dot }) => (
            <span key={zone} className="table-legend-item">
              <i style={{ background: dot }} />
              {label}
            </span>
          ))}
        </div>
      )}

      {isChampionsSwiss && (
        <div className="table-legend">
          {CHAMPIONS_LEAGUE_ZONES.map(({ zone, label, dot }) => (
            <span key={zone} className="table-legend-item">
              <i style={{ background: dot }} />
              {label}
            </span>
          ))}
        </div>
      )}

      {ph.groups && (
        <div className="groups-grid">
          {ph.groups.map((g) => (
            <div key={g.name}>
              <h4>Grupo {g.name}</h4>
              {table(g.table, simpleZone(def.type === "groups" ? def.advance : 0))}
            </div>
          ))}
        </div>
      )}

      {ph.ties && (
        <div className="ties">
          {ph.ties.map((t, i) => {
            const legs = t.fixtures.map((id) => career.fixtures.find((f) => f.id === id)).filter(Boolean) as Fixture[];
            return (
              <div key={i} className={`tie ${t.a === career.userClubId || t.b === career.userClubId ? "mine" : ""}`}>
                <div className={`club-cell ${t.winner === t.a ? "win" : ""}`}><Crest id={t.a} size="xs" />{name(t.a)}</div>
                <div className="tie-score">
                  {legs.map((l) => (
                    <button key={l.id} className="btn-link small" onClick={() => l.s && onOpenFixture(l)} disabled={!l.s}>
                      {l.s ? `${short(l.home)} ${l.s.h}-${l.s.a} ${short(l.away)}` : `${fmtDate(l.date, false)}`}
                    </button>
                  ))}
                  {t.agg && legs.length > 1 && <span className="muted small">agregado {t.agg[0]}-{t.agg[1]}</span>}
                  {t.pens && <span className="muted small">pênaltis {t.pens[0]}-{t.pens[1]}</span>}
                  {!t.b && <span className="muted small">folga</span>}
                </div>
                <div className={`club-cell end ${t.winner === t.b ? "win" : ""}`}>{t.b ? name(t.b) : ""}{t.b && <Crest id={t.b} size="xs" />}</div>
              </div>
            );
          })}
        </div>
      )}

      {!ph.ties && rounds.length > 0 && (
        <details>
          <summary>Jogos da fase ({fixtures.filter((f) => f.s).length}/{fixtures.length})</summary>
          <div className="rounds">
            {rounds.map((r) => (
              <div key={r} className="round">
                <h4>Rodada {r}</h4>
                {fixtures
                  .filter((f) => f.round === r)
                  .map((f) => (
                    <button key={f.id} className={`fixture ${f.home === career.userClubId || f.away === career.userClubId ? "mine" : ""}`} onClick={() => f.s && onOpenFixture(f)}>
                      <span>{short(f.home)}</span>
                      <b>{f.s ? `${f.s.h} x ${f.s.a}` : fmtDate(f.date, false).slice(0, 6)}</b>
                      <span>{short(f.away)}</span>
                    </button>
                  ))}
              </div>
            ))}
          </div>
        </details>
      )}

      {scorers.length > 0 && (
        <div className="two-cols">
          <div>
            <h4>Artilharia</h4>
            <table className="data">
              <tbody>
                {scorers.map((s, i) => (
                  <tr key={s.id}><td>{i + 1}</td><td>{s.name}</td><td className="muted">{s.club}</td><td><b>{s.goals}</b></td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <h4>Assistências</h4>
            <table className="data">
              <tbody>
                {assists.map((s, i) => (
                  <tr key={s.id}><td>{i + 1}</td><td>{s.name}</td><td className="muted">{s.club}</td><td><b>{s.assists}</b></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import {
  FORMATIONS,
  MENTALITY_LABEL,
  autoLineup,
  simulateMatch,
  type MatchSetup,
  type Mentality,
  type SimulationMode,
  type Tactics,
} from "@seja/engine";

interface Props {
  setups: MatchSetup[];
  mode: SimulationMode;
}

type Dimension = "formation" | "mentality" | "pressing" | "defensiveLine" | "passingStyle";
type Venue = "home" | "away" | "alternate";

const DIMENSION_LABEL: Record<Dimension, string> = {
  formation: "Formação",
  mentality: "Mentalidade",
  pressing: "Pressão",
  defensiveLine: "Linha",
  passingStyle: "Passe",
};

const LINE_LABEL: Record<string, string> = { low: "Baixa", medium: "Média", high: "Alta" };
const PASS_LABEL: Record<string, string> = { short: "Curto", mixed: "Misto", direct: "Direto" };

function optionsFor(dim: Dimension): { value: string; label: string }[] {
  switch (dim) {
    case "formation":
      return Object.keys(FORMATIONS).map((f) => ({ value: f, label: f }));
    case "mentality":
      return [-2, -1, 0, 1, 2].map((m) => ({ value: String(m), label: MENTALITY_LABEL[m] }));
    case "pressing":
      return [1, 2, 3, 4, 5].map((p) => ({ value: String(p), label: `Pressão ${p}` }));
    case "defensiveLine":
      return ["low", "medium", "high"].map((v) => ({ value: v, label: LINE_LABEL[v] }));
    case "passingStyle":
      return ["short", "mixed", "direct"].map((v) => ({ value: v, label: PASS_LABEL[v] }));
  }
}

function currentValue(dim: Dimension, t: Tactics): string {
  return String(t[dim]);
}

function buildVariant(base: MatchSetup, dim: Dimension, value: string): MatchSetup {
  const tactics: Tactics = { ...base.tactics };
  let lineup = base.lineup;
  switch (dim) {
    case "formation":
      tactics.formation = value;
      lineup = value === base.tactics.formation ? base.lineup : autoLineup(base.team, value);
      break;
    case "mentality":
      tactics.mentality = Number(value) as Mentality;
      break;
    case "pressing":
      tactics.pressing = Number(value);
      break;
    case "defensiveLine":
      tactics.defensiveLine = value as Tactics["defensiveLine"];
      break;
    case "passingStyle":
      tactics.passingStyle = value as Tactics["passingStyle"];
      break;
  }
  return { team: base.team, tactics, lineup };
}

interface Row {
  label: string;
  games: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  xgf: number;
  xga: number;
  poss: number;
  shots: number;
}

const emptyRow = (label: string): Row => ({ label, games: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, xgf: 0, xga: 0, poss: 0, shots: 0 });
const ppg = (r: Row) => (r.games ? (r.w * 3 + r.d) / r.games : 0);
const pct = (n: number, g: number) => (g ? `${((n / g) * 100).toFixed(1)}%` : "-");
const avg = (n: number, g: number, digits = 2) => (g ? (n / g).toFixed(digits) : "-");

const BATCH = 25;

export default function TacticsLab({ setups, mode }: Props) {
  const [teamId, setTeamId] = useState(setups[0]?.team.id ?? "");
  const [oppId, setOppId] = useState(setups[1]?.team.id ?? setups[0]?.team.id ?? "");
  const [games, setGames] = useState(250);
  const [venue, setVenue] = useState<Venue>("alternate");
  const [dim, setDim] = useState<Dimension>("formation");
  const [checked, setChecked] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [rows, setRows] = useState<Row[] | null>(null);
  const cancelRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const team = setups.find((s) => s.team.id === teamId);
  const opp = setups.find((s) => s.team.id === oppId);
  const options = optionsFor(dim);
  const current = team ? currentValue(dim, team.tactics) : "";

  const changeDim = (d: Dimension) => {
    setDim(d);
    setChecked([]);
  };

  const toggle = (v: string) => setChecked((c) => (c.includes(v) ? c.filter((x) => x !== v) : [...c, v]));

  const run = () => {
    if (!team || !opp || checked.length === 0) return;
    const values = options.filter((o) => checked.includes(o.value));
    const variants = values.map((o) => ({ setup: buildVariant(team, dim, o.value), row: emptyRow(o.label + (o.value === current ? " (atual)" : "")) }));
    const total = variants.length * games;
    let done = 0;
    let vi = 0;
    let seed = 1;
    cancelRef.current = false;
    setRunning(true);
    setProgress(0);
    setRows(null);

    const step = () => {
      if (cancelRef.current) {
        setRunning(false);
        return;
      }
      let n = 0;
      while (n < BATCH && vi < variants.length) {
        const { setup, row } = variants[vi];
        const atHome = venue === "home" || (venue === "alternate" && seed % 2 === 1);
        const res = atHome ? simulateMatch(setup, opp, mode, seed) : simulateMatch(opp, setup, mode, seed);
        const me = atHome ? res.home : res.away;
        const them = atHome ? res.away : res.home;
        row.games++;
        row.gf += me.stats.goals;
        row.ga += them.stats.goals;
        row.xgf += me.stats.xg;
        row.xga += them.stats.xg;
        row.poss += me.stats.possession;
        row.shots += me.stats.shots;
        if (me.stats.goals > them.stats.goals) row.w++;
        else if (me.stats.goals === them.stats.goals) row.d++;
        else row.l++;
        n++;
        done++;
        seed++;
        if (seed > games) {
          seed = 1;
          vi++;
        }
      }
      setProgress(done / total);
      if (vi >= variants.length) {
        setRows(variants.map((v) => v.row).sort((a, b) => ppg(b) - ppg(a)));
        setRunning(false);
        return;
      }
      timerRef.current = setTimeout(step, 0);
    };
    timerRef.current = setTimeout(step, 0);
  };

  const cancel = () => {
    cancelRef.current = true;
  };

  if (setups.length === 0) return <div className="card muted">Nenhum time disponível.</div>;

  return (
    <div>
      <div className="card controls">
        <label>
          Time
          <select value={teamId} onChange={(e) => setTeamId(e.target.value)} disabled={running}>
            {setups.map((s) => (
              <option key={s.team.id} value={s.team.id}>{s.team.name}</option>
            ))}
          </select>
        </label>
        <label>
          Adversário
          <select value={oppId} onChange={(e) => setOppId(e.target.value)} disabled={running}>
            {setups.map((s) => (
              <option key={s.team.id} value={s.team.id}>{s.team.name}</option>
            ))}
          </select>
        </label>
        <label>
          Jogos por variação
          <select value={games} onChange={(e) => setGames(Number(e.target.value))} disabled={running}>
            {[100, 250, 500, 1000].map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
        </label>
        <label>
          Mando
          <select value={venue} onChange={(e) => setVenue(e.target.value as Venue)} disabled={running}>
            <option value="home">Em casa</option>
            <option value="away">Fora</option>
            <option value="alternate">Alternando</option>
          </select>
        </label>
        <label>
          Variar
          <select value={dim} onChange={(e) => changeDim(e.target.value as Dimension)} disabled={running}>
            {(Object.keys(DIMENSION_LABEL) as Dimension[]).map((d) => (
              <option key={d} value={d}>{DIMENSION_LABEL[d]}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="card">
        <div className="lab-options">
          {options.map((o) => (
            <label key={o.value} className={`chip${checked.includes(o.value) ? " active" : ""}`}>
              <input type="checkbox" checked={checked.includes(o.value)} onChange={() => toggle(o.value)} disabled={running} />
              {o.label}
              {o.value === current && <span className="muted small">(atual)</span>}
            </label>
          ))}
        </div>
        <div className="controls">
          <button className="btn-secondary" onClick={() => setChecked(options.map((o) => o.value))} disabled={running}>
            Marcar todas
          </button>
          <button className="btn-secondary" onClick={() => setChecked([])} disabled={running}>
            Limpar
          </button>
          {running ? (
            <button className="btn-secondary" onClick={cancel}>Cancelar</button>
          ) : (
            <button className="btn-primary" onClick={run} disabled={!team || !opp || checked.length === 0}>
              Rodar {checked.length * games} jogos
            </button>
          )}
          <span className="muted small">O restante da tática e a escalação vêm da aba Partida.</span>
        </div>
        {(running || progress > 0) && (
          <div className="lab-progress">
            <div style={{ width: `${(progress * 100).toFixed(1)}%` }} />
            <span>{(progress * 100).toFixed(0)}%</span>
          </div>
        )}
      </div>

      {rows && rows.length > 0 && (
        <div className="card table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{DIMENSION_LABEL[dim]}</th>
                <th>V %</th>
                <th>E %</th>
                <th>D %</th>
                <th>GP/j</th>
                <th>GC/j</th>
                <th>xG pró</th>
                <th>xG contra</th>
                <th>Posse</th>
                <th>Finalizações</th>
                <th>Pts/j</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.label} className={i === 0 ? "lab-best" : undefined}>
                  <td>{r.label}</td>
                  <td>{pct(r.w, r.games)}</td>
                  <td>{pct(r.d, r.games)}</td>
                  <td>{pct(r.l, r.games)}</td>
                  <td>{avg(r.gf, r.games)}</td>
                  <td>{avg(r.ga, r.games)}</td>
                  <td>{avg(r.xgf, r.games)}</td>
                  <td>{avg(r.xga, r.games)}</td>
                  <td>{avg(r.poss, r.games, 1)}%</td>
                  <td>{avg(r.shots, r.games, 1)}</td>
                  <td><strong>{ppg(r).toFixed(2)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">{rows[0].games} jogos por variação · seeds 1..{rows[0].games}</p>
        </div>
      )}
    </div>
  );
}

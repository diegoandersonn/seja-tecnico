"use client";

import { useState } from "react";
import { POSITION_LABEL, type DetailedMatch, type MatchResult, type TeamMatchReport, type TeamStats } from "@seja/engine";
import { WORLD } from "@seja/data";
import Crest from "./career/Crest";
import ManagerPanel from "./ManagerPanel";
import MapsView from "./MapsView";
import { fmtMinute, ratingClass } from "./format";
import PitchView, { type LiveState } from "./PitchView";

const STAT_ROWS: { key: keyof TeamStats | "passAcc"; label: string; pct?: boolean }[] = [
  { key: "possession", label: "Posse de bola", pct: true },
  { key: "xg", label: "Gols esperados (xG)" },
  { key: "shots", label: "Finalizações" },
  { key: "shotsOnTarget", label: "No alvo" },
  { key: "shotsBlocked", label: "Bloqueadas" },
  { key: "bigChances", label: "Grandes chances" },
  { key: "passes", label: "Passes" },
  { key: "passAcc", label: "Precisão de passe", pct: true },
  { key: "dribbles", label: "Dribles certos" },
  { key: "tackles", label: "Desarmes" },
  { key: "interceptions", label: "Interceptações" },
  { key: "saves", label: "Defesas do goleiro" },
  { key: "corners", label: "Escanteios" },
  { key: "offsides", label: "Impedimentos" },
  { key: "fouls", label: "Faltas" },
  { key: "yellowCards", label: "Amarelos" },
  { key: "redCards", label: "Vermelhos" },
];

function statValue(s: TeamStats, key: (typeof STAT_ROWS)[number]["key"]): number {
  if (key === "passAcc") return s.passes ? Math.round((s.passesCompleted / s.passes) * 100) : 0;
  return s[key];
}

const EVENT_ICON: Record<string, string> = {
  goal: "⚽",
  "penalty-miss": "❌",
  chance: "💨",
  yellow: "🟨",
  red: "🟥",
  sub: "🔁",
  injury: "🚑",
  tactic: "📋",
  kickoff: "🏁",
  halftime: "⏸",
  fulltime: "🏁",
  extratime: "⏱",
  shootout: "🥅",
  referee: "🧑‍⚖️",
};

export default function MatchReport({
  result: initial,
  engine,
  onFinished,
  summary,
  onExit,
}: {
  result: MatchResult;
  /** Partida ao vivo: o motor avança conforme a animação, e o usuário pode intervir. */
  engine?: DetailedMatch;
  onFinished?: (r: MatchResult) => void;
  /** Abre direto no resultado (jogo simulado): a animação fica disponível como replay. */
  summary?: boolean;
  /** "Encerrar" sai da tela do jogo (em vez de só recolher a animação). */
  onExit?: () => void;
}) {
  const [closed, setClosed] = useState(!!summary && !engine);
  const hasLive = (!!initial.plays?.length || !!engine) && !closed;
  const [tab, setTab] = useState<"live" | "stats" | "events" | "players" | "maps">(hasLive ? "live" : "stats");
  const [live, setLive] = useState<LiveState>({ score: [0, 0], pens: null, minute: 0, done: !hasLive, idx: 0 });
  const [forceReveal, setForceReveal] = useState(false);
  const [final, setFinal] = useState<MatchResult | null>(engine ? null : initial);
  const [source] = useState(() => (engine ? { plays: engine.plays, advance: () => engine.advance() } : undefined));

  const finishEngine = () => {
    if (!engine || final) return final;
    while (engine.advance());
    const r = engine.snapshot();
    setFinal(r);
    onFinished?.(r);
    return r;
  };
  const handleLive = (s: LiveState) => {
    setLive(s);
    if (s.done) finishEngine();
  };
  const reveal = () => {
    finishEngine();
    setForceReveal(true);
  };

  const result = final ?? initial;
  const revealed = (!hasLive || live.done || forceReveal) && !!final;
  const canReplay = closed && !!(final ?? initial).plays?.length;
  const close = () => {
    finishEngine();
    if (onExit) return onExit();
    setForceReveal(true);
    setClosed(true);
    setTab("stats");
  };
  const reopen = () => {
    setForceReveal(true);
    setClosed(false);
    setTab("live");
  };
  const { home } = result;
  // times com cores parecidas: o visitante usa a cor secundária nas barras e gráficos
  const away = sameColor(result.home.colors.primary, result.away.colors.primary)
    ? { ...result.away, colors: { primary: result.away.colors.secondary, secondary: result.away.colors.primary } }
    : result.away;
  const allGoals = result.events.filter((e) => e.type === "goal");
  const shown = revealed ? [home.stats.goals, away.stats.goals] : live.score;
  // durante a animação, só aparecem os gols que já aconteceram
  const goals = revealed
    ? allGoals
    : [
        ...allGoals.filter((g) => g.side === "home").slice(0, live.score[0]),
        ...allGoals.filter((g) => g.side === "away").slice(0, live.score[1]),
      ];

  return (
    <div className="card report">
      <div className="scoreboard">
        <TeamBadge team={home} />
        <div className="score">
          {shown[0]} <span>x</span> {shown[1]}
          {revealed && result.penalties && <div className="small">pênaltis {result.penalties[0]} x {result.penalties[1]}</div>}
          {!revealed && live.pens && <div className="small">pênaltis {live.pens[0]} x {live.pens[1]}</div>}
          {revealed && result.extraTime && !result.penalties && <div className="small muted">após prorrogação</div>}
          <div className="muted small">
            {revealed ? (
              <>
                {result.mode === "detailed" ? "Lance a lance" : "Estatístico"} · seed {result.seed}
              </>
            ) : (
              <>
                🔴 Ao vivo · {fmtMinute(live.minute)} ·{" "}
                <button className="btn-skip-result" onClick={reveal}>⏭ Pular para o resultado final</button>
              </>
            )}
          </div>
        </div>
        <TeamBadge team={away} />
      </div>
      <div className="scorers">
        <div>
          {goals.filter((g) => g.side === "home").map((g, i) => (
            <div key={i}>{fmtMinute(g.minute)} {scorerName(g.text)}</div>
          ))}
        </div>
        <div className="right">
          {goals.filter((g) => g.side === "away").map((g, i) => (
            <div key={i}>{scorerName(g.text)} {fmtMinute(g.minute)}</div>
          ))}
        </div>
      </div>

      <div className="tabs small-tabs">
        {hasLive ? (
          <button className={tab === "live" ? "active" : ""} onClick={() => setTab("live")}>Ao vivo</button>
        ) : null}
        {canReplay && <button onClick={reopen}>▶ Ver animação</button>}
        <button className={tab === "stats" ? "active" : ""} onClick={() => setTab("stats")}>Estatísticas</button>
        <button className={tab === "events" ? "active" : ""} onClick={() => setTab("events")}>Lances</button>
        <button className={tab === "players" ? "active" : ""} onClick={() => setTab("players")}>Jogadores</button>
        {result.mode === "detailed" && (
          <button className={tab === "maps" ? "active" : ""} onClick={() => setTab("maps")}>Mapas</button>
        )}
      </div>

      {hasLive && (
        <div style={{ display: tab === "live" ? "block" : "none" }}>
          <PitchView result={initial} source={source} onUpdate={handleLive} onClose={close} />
          {engine && !live.done && !final && <ManagerPanel engine={engine} minute={live.minute} />}
        </div>
      )}

      {tab !== "live" && !revealed && (
        <p className="muted">
          Estatísticas, lances e notas aparecem ao fim da partida.{" "}
          <button className="btn-link" onClick={reveal}>Mostrar agora (spoiler)</button>
        </p>
      )}

      {revealed && tab === "stats" && (
        <>
          <div className="strength">
            {(["overall", "attack", "midfield", "defense", "goalkeeping"] as const).map((k) => (
              <div key={k} className="strength-row">
                <b>{home.strength[k]}</b>
                <span>{{ overall: "Overall", attack: "Ataque", midfield: "Meio", defense: "Defesa", goalkeeping: "Goleiro" }[k]}</span>
                <b>{away.strength[k]}</b>
              </div>
            ))}
          </div>
          <div className="stats">
            {STAT_ROWS.map((row) => {
              const h = statValue(home.stats, row.key);
              const a = statValue(away.stats, row.key);
              const total = row.pct ? 100 : h + a || 1;
              const hw = row.key === "passAcc" ? (h / (h + a || 1)) * 100 : (h / total) * 100;
              return (
                <div key={row.key} className="stat-row">
                  <div className="stat-label">
                    <b>{row.key === "xg" ? h.toFixed(2) : h}{row.pct ? "%" : ""}</b>
                    <span>{row.label}</span>
                    <b>{row.key === "xg" ? a.toFixed(2) : a}{row.pct ? "%" : ""}</b>
                  </div>
                  <div className="bar">
                    <div style={{ width: `${hw}%`, background: home.colors.primary }} />
                    <div style={{ width: `${100 - hw}%`, background: away.colors.primary }} />
                  </div>
                </div>
              );
            })}
          </div>
          {result.mode === "detailed" && <XgChart result={result} />}
        </>
      )}

      {revealed && tab === "events" && (
        <ul className="timeline">
          {result.events.map((e, i) => (
            <li key={i} className={`ev ev-${e.side ?? "neutral"} ev-${e.type}`}>
              <span className="min">{fmtMinute(e.minute)}</span>
              <span>{EVENT_ICON[e.type]}</span>
              <span>{e.text}</span>
            </li>
          ))}
        </ul>
      )}

      {revealed && final && tab === "maps" && <MapsView result={final} />}

      {revealed && tab === "players" && (
        <div className="two-cols">
          <PlayersTable team={home} />
          <PlayersTable team={away} />
        </div>
      )}
    </div>
  );
}

function sameColor(a: string, b: string) {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
  const [x, y] = [p(a), p(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 110;
}

function scorerName(text: string) {
  const m = text.match(/! (.+?)(?: de | em | na | após |,|\.)/);
  return m ? m[1] : "";
}

function TeamBadge({ team }: { team: TeamMatchReport }) {
  return (
    <div className="badge">
      {WORLD.clubs[team.teamId] ? (
        <Crest id={team.teamId} />
      ) : (
        <div className="crest" style={{ background: team.colors.primary, color: team.colors.secondary }}>
          {team.shortName}
        </div>
      )}
      <div>{team.name}</div>
      <div className="muted small">{team.tactics.formation}</div>
    </div>
  );
}

function PlayersTable({ team }: { team: TeamMatchReport }) {
  const players = [...team.players].sort((a, b) => Number(b.started) - Number(a.started));
  const best = Math.max(...team.players.map((p) => p.rating));
  return (
    <div className="table-wrap">
      <h4>{team.name}</h4>
      <table className="data player-stats">
        <thead>
          <tr>
            <th>Pos</th>
            <th>Jogador</th>
            <th title="Nota">Nota</th>
            <th title="Minutos">Min</th>
            <th title="Gols">G</th>
            <th title="Assistências">A</th>
            <th title="Finalizações (no alvo)">Fin</th>
            <th title="xG">xG</th>
            <th title="Passes certos/tentados">Passes</th>
            <th title="Passes decisivos">PD</th>
            <th title="Desarmes + interceptações">Des</th>
            <th title="Defesas">Def</th>
            <th title="Energia final">Ener</th>
          </tr>
        </thead>
        <tbody>
          {players.map((p) => {
            const minutes = (p.minuteOut ?? 90) - Math.max(0, p.minuteIn);
            return (
              <tr key={p.id} className={p.started ? "" : "sub-row"}>
                <td>{POSITION_LABEL[p.position]}</td>
                <td>
                  {p.name}
                  {p.rating === best && " ⭐"}
                  {p.yellow > 0 && " 🟨"}
                  {p.red && " 🟥"}
                  {p.injured && " 🚑"}
                  {!p.started && <span className="muted"> ↑{p.minuteIn}{"'"}</span>}
                  {p.started && p.minuteOut != null && <span className="muted"> ↓{p.minuteOut}{"'"}</span>}
                </td>
                <td><span className={ratingClass(p.rating)}>{p.rating.toFixed(1)}</span></td>
                <td>{minutes}</td>
                <td>{p.goals || ""}</td>
                <td>{p.assists || ""}</td>
                <td>{p.shots ? `${p.shots} (${p.shotsOnTarget})` : ""}</td>
                <td>{p.xg ? p.xg.toFixed(2) : ""}</td>
                <td>{p.passes ? `${p.passesCompleted}/${p.passes}` : ""}</td>
                <td>{p.keyPasses || ""}</td>
                <td>{p.tackles + p.interceptions || ""}</td>
                <td>{p.saves || ""}</td>
                <td>
                  <div className="energy"><div style={{ width: `${p.energy}%` }} /></div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function XgChart({ result }: { result: MatchResult }) {
  const data = result.xgTimeline;
  const max = Math.max(1, ...data.map((d) => Math.max(d.home, d.away)));
  const W = 600;
  const H = 160;
  const x = (m: number) => (m / Math.max(90, data[data.length - 1]?.minute ?? 90)) * W;
  const y = (v: number) => H - (v / max) * (H - 10);
  const path = (k: "home" | "away") => data.map((d, i) => `${i ? "L" : "M"}${x(d.minute)},${y(d[k])}`).join(" ");
  const goals = result.events.filter((e) => e.type === "goal");
  const awayColor = sameColor(result.home.colors.primary, result.away.colors.primary) ? result.away.colors.secondary : result.away.colors.primary;
  return (
    <div className="xg-chart">
      <h4>xG acumulado</h4>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <line x1={x(45)} x2={x(45)} y1={0} y2={H} className="half-line" />
        <path d={path("home")} stroke={result.home.colors.primary} />
        <path d={path("away")} stroke={awayColor} strokeDasharray="6 3" />
        {goals.map((g, i) => (
          <circle key={i} cx={x(Math.floor(g.minute))} cy={8} r={5} fill={g.side === "home" ? result.home.colors.primary : awayColor} />
        ))}
      </svg>
    </div>
  );
}

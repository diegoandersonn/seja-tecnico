"use client";

import { useRef, useState } from "react";
import { randomSeed, simulateMatch, teamOverall, type MatchOptions, type MatchResult, type MatchSetup, type SimulationMode, type TeamData, type Weather } from "@seja/engine";
import { WORLD } from "@seja/data";
import Crest from "./career/Crest";
import LineupBoard from "./LineupBoard";
import { LiveMatch, type PreparedMatch } from "./LiveMatch";
import MatchReport from "./MatchReport";
import { ovrClass } from "./format";

export interface FriendlyOptions {
  weather: Weather;
  heavyPitch: boolean;
  referee: string;
  strictness: number;
  knockout: boolean;
  control: "none" | "home" | "away";
  homeAdvantage: boolean;
}

interface Props {
  setups: MatchSetup[];
  home: MatchSetup;
  away: MatchSetup;
  onHome: (id: string) => void;
  onAway: (id: string) => void;
  onUpdate: (s: MatchSetup) => void;
  opts: FriendlyOptions;
  onOpts: (o: FriendlyOptions) => void;
  mode: SimulationMode;
  onMode: (mode: SimulationMode) => void;
}

/** Escudo real (clubes do mundo) ou círculo com as cores (times importados). */
function TeamCrest({ team, size }: { team: TeamData; size?: "xs" | "small" | "lg" }) {
  if (WORLD.clubs[team.id]) return <Crest id={team.id} size={size} />;
  return (
    <div className={`crest ${size ?? ""}`} style={{ background: team.colors.primary, color: team.colors.secondary }} title={team.name}>
      {team.shortName}
    </div>
  );
}

export default function Friendly({ setups, home, away, onHome, onAway, onUpdate, opts, onOpts, mode, onMode }: Props) {
  const [stage, setStage] = useState<"pick" | "prematch" | "match">("pick");
  const [side, setSide] = useState<"home" | "away">("home");
  const [seed, setSeed] = useState("");
  const [result, setResult] = useState<MatchResult | null>(null);
  const [live, setLive] = useState<{ prepared: PreparedMatch; key: number } | null>(null);
  const keyRef = useRef(0);
  const same = home.team.id === away.team.id;
  const sorted = [...setups].sort((a, b) => a.team.name.localeCompare(b.team.name, "pt-BR"));

  const prepare = (control: FriendlyOptions["control"]): PreparedMatch => {
    const options: MatchOptions = {
      homeAdvantage: opts.homeAdvantage,
      weather: opts.weather,
      heavyPitch: opts.heavyPitch,
      referee: { name: opts.referee || "Árbitro", strictness: opts.strictness },
      knockout: opts.knockout,
      manual: control === "none" ? {} : { [control]: true },
    };
    return { home, away, options, seed: seed ? Number(seed) : randomSeed() };
  };
  const play = () => {
    setResult(null);
    setLive({ prepared: prepare(opts.control), key: ++keyRef.current });
    setStage("match");
    window.scrollTo({ top: 0 });
  };
  const simulate = () => {
    const p = prepare("none");
    setLive(null);
    setResult(simulateMatch(p.home, p.away, mode, p.seed, p.options));
    setStage("match");
    window.scrollTo({ top: 0 });
  };

  const style = { ["--club" as string]: home.team.colors.primary, ["--opp" as string]: away.team.colors.primary };

  const teamSide = (s: MatchSetup, onPick: (id: string) => void, label: string) => (
    <div className="pm-team">
      <span className="muted small">{label}</span>
      <TeamCrest team={s.team} size="lg" />
      <select className="fr-select" value={s.team.id} onChange={(e) => onPick(e.target.value)}>
        {sorted.map((x) => <option key={x.team.id} value={x.team.id}>{x.team.name}</option>)}
      </select>
      <span className="small">força <span className={ovrClass(teamOverall(s.team, s.tactics, s.lineup))}>{teamOverall(s.team, s.tactics, s.lineup)}</span> · {s.tactics.formation}</span>
    </div>
  );

  const hero = (editable: boolean) => (
    <div className="pm-hero">
      <div className="pm-meta"><span className="comp-badge">Amistoso</span></div>
      <div className="pm-versus">
        {editable ? teamSide(home, onHome, "Mandante") : <div className="pm-team"><TeamCrest team={home.team} size="lg" /><b>{home.team.name}</b><span className="muted small">{home.tactics.formation}</span></div>}
        <div className="pm-vs">
          VS
          {editable && <button className="btn-link small fr-swap" onClick={() => { onHome(away.team.id); onAway(home.team.id); }} title="Inverter mando">⇄ inverter</button>}
        </div>
        {editable ? teamSide(away, onAway, "Visitante") : <div className="pm-team"><TeamCrest team={away.team} size="lg" /><b>{away.team.name}</b><span className="muted small">{away.tactics.formation}</span></div>}
      </div>
    </div>
  );

  const optionsCard = (
    <div className="card">
      <h3>Condições da partida</h3>
      <div className="fr-options">
        <label>Clima
          <select value={opts.weather} onChange={(e) => onOpts({ ...opts, weather: e.target.value as Weather })}>
            <option value="clear">☀️ Tempo bom</option>
            <option value="rain">🌧️ Chuva</option>
            <option value="heat">🔥 Calor</option>
            <option value="cold">❄️ Frio</option>
          </select>
        </label>
        <label>Árbitro<input value={opts.referee} onChange={(e) => onOpts({ ...opts, referee: e.target.value })} /></label>
        <label>Rigor do árbitro: <b>{opts.strictness}</b><input type="range" min={1} max={5} value={opts.strictness} onChange={(e) => onOpts({ ...opts, strictness: Number(e.target.value) })} /></label>
        <label>Seed<input value={seed} onChange={(e) => setSeed(e.target.value.replace(/\D/g, ""))} placeholder="aleatória" /></label>
        <label>Simulação direta
          <select value={mode} onChange={(e) => onMode(e.target.value as SimulationMode)}>
            <option value="detailed">Lance a lance</option>
            <option value="statistical">Estatístico</option>
          </select>
        </label>
        <label>Você comanda
          <select value={opts.control} onChange={(e) => onOpts({ ...opts, control: e.target.value as FriendlyOptions["control"] })}>
            <option value="none">Ninguém (só assistir)</option>
            <option value="home">{home.team.name}</option>
            <option value="away">{away.team.name}</option>
          </select>
        </label>
      </div>
      <div className="fr-checks">
        <label><input type="checkbox" checked={opts.homeAdvantage} onChange={(e) => onOpts({ ...opts, homeAdvantage: e.target.checked })} /> Fator casa</label>
        <label><input type="checkbox" checked={opts.heavyPitch} onChange={(e) => onOpts({ ...opts, heavyPitch: e.target.checked })} /> Gramado pesado</label>
        <label><input type="checkbox" checked={opts.knockout} onChange={(e) => onOpts({ ...opts, knockout: e.target.checked })} /> Mata-mata (prorrogação e pênaltis)</label>
      </div>
    </div>
  );

  if (stage === "match") {
    return (
      <div className="match-screen">
        <div className="match-screen-bar">
          <button className="btn-secondary" onClick={() => { setLive(null); setResult(null); setStage("prematch"); }}>← Voltar ao pré-jogo</button>
          <div className="msb-info"><span className="comp-badge">Amistoso</span><span className="muted small">{home.team.name} × {away.team.name}</span></div>
          <button className="btn-primary" onClick={play}>↻ Jogar de novo</button>
        </div>
        {live && <LiveMatch key={live.key} prepared={live.prepared} onFinished={() => undefined} />}
        {result && <MatchReport key={`${result.seed}-${result.mode}`} result={result} />}
      </div>
    );
  }

  if (stage === "prematch") {
    const cur = side === "home" ? home : away;
    return (
      <div className="prematch" style={style}>
        {hero(false)}
        <div className="fr-side-toggle segmented">
          <button className={side === "home" ? "active" : ""} onClick={() => setSide("home")}><TeamCrest team={home.team} size="xs" /> {home.team.name}</button>
          <button className={side === "away" ? "active" : ""} onClick={() => setSide("away")}><TeamCrest team={away.team} size="xs" /> {away.team.name}</button>
        </div>
        <LineupBoard
          key={cur.team.id}
          team={cur.team}
          tactics={cur.tactics}
          lineup={cur.lineup}
          onChange={(p) => onUpdate({ ...cur, ...p })}
          tacticsNote={cur.team.name}
          side={optionsCard}
        />
        <div className="pm-actions">
          <button className="btn-secondary" onClick={() => setStage("pick")}>← Trocar times</button>
          <div style={{ flex: 1 }} />
          <button className="btn-secondary" onClick={simulate}>⚡ Simulação rápida</button>
          <button className="btn-primary pm-play" onClick={play}>▶ Simular apenas</button>
        </div>
      </div>
    );
  }

  return (
    <div className="prematch" style={style}>
      {hero(true)}
      <div className="pm-actions fr-pick-actions">
        {same && <span className="error small">Escolha dois times diferentes.</span>}
        <div style={{ flex: 1 }} />
        <button className="btn-secondary" disabled={same} onClick={simulate}>⚡ Simulação rápida</button>
        <button className="btn-primary pm-play" disabled={same} onClick={() => setStage("prematch")}>📋 Preparar o jogo</button>
      </div>
    </div>
  );
}

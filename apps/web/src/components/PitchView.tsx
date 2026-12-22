"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { MatchResult, Side } from "@seja/engine";
import { fmtMinute } from "./format";
import { L, W, PitchSim, type PlaySource, type SoundName } from "./pitchSim";
import { MatchAudio } from "./audio";

const PX = 10;
const PAD = 4;
const CW = (L + PAD * 2) * PX;
const CH = (W + PAD * 2) * PX;

function hexDistance(a: string, b: string) {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
  const [x, y] = [p(a), p(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

type Colors = Record<Side, { fill: string; stroke: string; gk: string }>;

function drawPitch(ctx: CanvasRenderingContext2D, heavy: boolean) {
  ctx.fillStyle = heavy ? "#3f5f2a" : "#1f6f3a";
  ctx.fillRect(-PAD * PX, -PAD * PX, CW, CH);
  for (let i = 0; i < 14; i += 2) {
    ctx.fillStyle = heavy ? "#466a2f" : "#237a41";
    ctx.fillRect(((i * L) / 14) * PX, 0, (L / 14) * PX, W * PX);
  }
  ctx.save();
  ctx.scale(PX, PX);
  ctx.strokeStyle = "rgba(255,255,255,.85)";
  ctx.lineWidth = 0.15;
  ctx.strokeRect(0, 0, L, W);
  ctx.beginPath();
  ctx.moveTo(L / 2, 0);
  ctx.lineTo(L / 2, W);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(L / 2, W / 2, 9.15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "white";
  for (const side of [0, 1]) {
    const x = side ? L : 0;
    const s = side ? -1 : 1;
    ctx.strokeRect(side ? L - 16.5 : 0, W / 2 - 20.16, 16.5, 40.32);
    ctx.strokeRect(side ? L - 5.5 : 0, W / 2 - 9.16, 5.5, 18.32);
    ctx.beginPath();
    ctx.arc(x + s * 11, W / 2, 9.15, side ? Math.PI - 0.93 : -0.93, side ? Math.PI + 0.93 : 0.93);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + s * 11, W / 2, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeRect(side ? L : -2, W / 2 - 3.66, 2, 7.32);
  }
  ctx.beginPath();
  ctx.arc(L / 2, W / 2, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, sim: PitchSim, r: MatchResult, colors: Colors, follow: boolean, rain: number[]) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#14532d";
  ctx.fillRect(0, 0, CW, CH);
  // câmera: campo inteiro ou acompanhando a bola com zoom
  if (follow) {
    const z = 1.9;
    const cx = Math.max(CW / z / 2 - PAD * PX, Math.min(L * PX - CW / z / 2 + PAD * PX, sim.ball.x * PX));
    const cy = Math.max(CH / z / 2 - PAD * PX, Math.min(W * PX - CH / z / 2 + PAD * PX, sim.ball.y * PX));
    ctx.setTransform(z, 0, 0, z, CW / 2 - cx * z, CH / 2 - cy * z);
  } else {
    ctx.setTransform(1, 0, 0, 1, PAD * PX, PAD * PX);
  }
  drawPitch(ctx, !!r.options?.heavyPitch);

  ctx.save();
  ctx.scale(PX, PX);
  if (sim.offsideLine) {
    ctx.strokeStyle = "rgba(250,204,21,.9)";
    ctx.lineWidth = 0.2;
    ctx.setLineDash([1, 0.6]);
    ctx.beginPath();
    ctx.moveTo(sim.offsideLine.x, 0);
    ctx.lineTo(sim.offsideLine.x, W);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const dots = [...sim.dots.values()].filter((d) => d.active).sort((a, b) => a.pos.y - b.pos.y);
  for (const d of dots) {
    const c = colors[d.side];
    ctx.fillStyle = "rgba(0,0,0,.25)";
    ctx.beginPath();
    ctx.ellipse(d.pos.x + 0.3, d.pos.y + 0.5, 1.4, 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(d.pos.x, d.pos.y, 1.3, 0, Math.PI * 2);
    ctx.fillStyle = d.gk ? c.gk : c.fill;
    ctx.fill();
    ctx.lineWidth = 0.25;
    ctx.strokeStyle = sim.owner === d.id ? "#fde047" : c.stroke;
    ctx.stroke();
    const en = sim.energy[d.id] ?? 100;
    ctx.beginPath();
    ctx.arc(d.pos.x, d.pos.y, 1.75, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * en) / 100);
    ctx.lineWidth = 0.28;
    ctx.strokeStyle = en > 70 ? "#4ade80" : en > 50 ? "#facc15" : "#f87171";
    ctx.stroke();
    ctx.fillStyle = d.gk ? "#111" : c.stroke;
    ctx.font = "bold 1.25px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(d.number), d.pos.x, d.pos.y + 0.05);
    if (sim.owner === d.id || (follow && d.active)) {
      const label = d.name.split(" ").slice(-1)[0];
      ctx.font = `600 ${sim.owner === d.id ? 1.5 : 1.1}px system-ui`;
      ctx.fillStyle = "rgba(0,0,0,.55)";
      const w = ctx.measureText(label).width + 1;
      ctx.fillRect(d.pos.x - w / 2, d.pos.y - 3.9, w, 1.9);
      ctx.fillStyle = "white";
      ctx.fillText(label, d.pos.x, d.pos.y - 2.9);
    }
  }

  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.beginPath();
  ctx.ellipse(sim.ball.x + sim.ballH * 0.3, sim.ball.y + 0.3 + sim.ballH * 0.2, 0.55, 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(sim.ball.x, sim.ball.y - sim.ballH * 0.5, 0.6 + sim.ballH * 0.05, 0, Math.PI * 2);
  ctx.fillStyle = "white";
  ctx.fill();
  ctx.lineWidth = 0.12;
  ctx.strokeStyle = "#111";
  ctx.stroke();
  ctx.restore();

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const weather = r.options?.weather;
  if (weather === "rain") {
    ctx.strokeStyle = "rgba(200,220,255,.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < rain.length; i += 2) {
      const x = (rain[i] + sim.time * 40) % CW;
      const y = (rain[i + 1] + sim.time * 420) % CH;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 4, y + 14);
    }
    ctx.stroke();
  } else if (weather === "heat") {
    ctx.fillStyle = "rgba(255,150,40,.08)";
    ctx.fillRect(0, 0, CW, CH);
  } else if (weather === "cold") {
    ctx.fillStyle = "rgba(120,170,255,.08)";
    ctx.fillRect(0, 0, CW, CH);
  }

  ctx.fillStyle = "rgba(0,0,0,.65)";
  ctx.fillRect(CW / 2 - 200, 6, 400, 30);
  ctx.fillStyle = "white";
  ctx.font = "bold 18px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const pens = sim.pens ? `  (${sim.pens[0]}-${sim.pens[1]} pên.)` : "";
  ctx.fillText(`${r.home.shortName}  ${sim.score[0]} - ${sim.score[1]}  ${r.away.shortName}${pens}    ${fmtMinute(sim.minute)}`, CW / 2, 22);

  if (sim.flashLeft > 0 && sim.flash) {
    ctx.globalAlpha = Math.min(1, sim.flashLeft * 2);
    ctx.fillStyle = "rgba(0,0,0,.6)";
    ctx.fillRect(0, CH / 2 - 40, CW, 80);
    ctx.fillStyle = sim.flash.startsWith("GO") ? "#fde047" : "white";
    ctx.font = "bold 42px system-ui";
    ctx.fillText(sim.flash, CW / 2, CH / 2);
    ctx.globalAlpha = 1;
  }
}

const SPEEDS = [0.5, 1, 2, 4, 8, 16];

export interface LiveState {
  score: [number, number];
  pens: [number, number] | null;
  minute: number;
  done: boolean;
  /** jogada atual (para retomar de onde parou após um travamento por falta de jogadas no buffer) */
  idx: number;
}

export interface PitchViewHandle {
  /** Recria a simulação e avança rapidamente até a jogada `idx` (recuperação de partida ao vivo multiplayer). */
  resumeFrom: (idx: number) => void;
}

interface RosterRow {
  id: string;
  name: string;
  number: number;
  energy: number;
}

interface Roster {
  home: RosterRow[];
  away: RosterRow[];
  subs: PitchSim["subs"];
}

function buildRoster(sim: PitchSim): Roster {
  const rows = (side: Side) =>
    [...sim.dots.values()]
      .filter((d) => d.active && d.side === side && !d.leaving)
      .sort((a, b) => a.base.x - b.base.x || a.base.y - b.base.y)
      .map((d) => ({ id: d.id, name: d.name, number: d.number, energy: sim.energy[d.id] ?? 100 }));
  return { home: rows("home"), away: rows("away"), subs: [...sim.subs] };
}

interface Marker {
  idx: number;
  minute: number;
  side: Side;
  icon: string;
}

function markers(source: PlaySource): Marker[] {
  const out: Marker[] = [];
  source.plays.forEach((p, idx) => {
    if (p.type === "shot" && p.outcome === "goal") out.push({ idx, minute: p.m, side: p.side, icon: "⚽" });
    else if (p.type === "red") out.push({ idx, minute: p.m, side: p.side, icon: "🟥" });
    else if (p.type === "shot" && (p.xg ?? 0) >= 0.25) out.push({ idx, minute: p.m, side: p.side, icon: "•" });
  });
  return out;
}

const PitchView = forwardRef<PitchViewHandle, {
  result: MatchResult;
  source?: PlaySource;
  onUpdate?: (s: LiveState) => void;
  /** "Encerrar": fecha a animação e deixa só o resultado. */
  onClose?: () => void;
  /** Partida ao vivo multiplayer: o buffer de jogadas pode ficar temporariamente para trás sem a partida ter terminado de verdade. @default true */
  liveFinished?: boolean;
}>(function PitchView({ result, source, onUpdate, onClose, liveFinished = true }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<PitchSim | null>(null);
  const audioRef = useRef<MatchAudio | null>(null);
  const seekRef = useRef<number | null>(null);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(2);
  const [follow, setFollow] = useState(false);
  const [tilt, setTilt] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [caption, setCaption] = useState("");
  const [finished, setFinished] = useState(false);
  const [roster, setRoster] = useState<Roster>({ home: [], away: [], subs: [] });
  const [progress, setProgress] = useState({ idx: 0, total: 1, minute: 0, marks: [] as Marker[] });
  const [runKey, setRunKey] = useState(0);
  const playingRef = useRef(playing);
  const speedRef = useRef(speed);
  const followRef = useRef(follow);
  const onUpdateRef = useRef(onUpdate);
  const liveFinishedRef = useRef(liveFinished);
  useEffect(() => {
    playingRef.current = playing;
    speedRef.current = speed;
    followRef.current = follow;
    onUpdateRef.current = onUpdate;
    liveFinishedRef.current = liveFinished;
  }, [playing, speed, follow, onUpdate, liveFinished]);

  useEffect(() => {
    const audio = new MatchAudio();
    audioRef.current = audio;
    return () => audio.dispose();
  }, []);

  useEffect(() => {
    audioRef.current?.setEnabled(soundOn);
    audioRef.current?.crowdAmbience(soundOn && !finished);
  }, [soundOn, finished]);

  const src: PlaySource = source ?? { plays: result.plays ?? [] };

  useEffect(() => {
    if (!canvasRef.current || !src.plays) return;
    const sim = new PitchSim(result, src);
    simRef.current = sim;
    const audio = audioRef.current;
    const play = (s: SoundName) => {
      if (!audio?.enabled) return;
      if (s === "whistleShort") audio.whistle("short");
      else if (s === "whistleLong") audio.whistle("long");
      else if (s === "whistleEnd") audio.whistle("triple");
      else if (s === "kick") audio.kick();
      else if (s === "goal") {
        audio.netHit();
        audio.goalCrowd();
      } else if (s === "ooh") audio.ooh();
      else if (s === "net") audio.netHit();
    };
    sim.sound = play;
    if (seekRef.current !== null) {
      sim.fastForward(seekRef.current);
      seekRef.current = null;
    }
    const ctx = canvasRef.current.getContext("2d")!;
    const homeC = result.home.colors;
    const awayC = result.away.colors;
    const clash = hexDistance(homeC.primary, awayC.primary) < 120;
    const colors: Colors = {
      home: { fill: homeC.primary, stroke: homeC.secondary, gk: "#f59e0b" },
      away: clash ? { fill: awayC.secondary, stroke: awayC.primary, gk: "#22d3ee" } : { fill: awayC.primary, stroke: awayC.secondary, gk: "#22d3ee" },
    };
    const rain = Array.from({ length: 240 }, (_, i) => (i % 2 ? Math.random() * CH : Math.random() * CW));
    let raf = 0;
    let last = performance.now();
    let lastCaption = "";
    let lastKey = "";
    const loop = (now: number) => {
      const real = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (playingRef.current) {
        let rem = real * speedRef.current;
        while (rem > 0 && !sim.done && !sim.pauseRequested) {
          const dt = Math.min(rem, 1 / 60);
          sim.step(dt);
          rem -= dt;
        }
      }
      draw(ctx, sim, result, colors, followRef.current, rain);
      const key = `${sim.score.join("-")}|${sim.pens?.join("-")}|${Math.floor(sim.minute)}|${sim.done}|${sim.subs.length}`;
      if (key !== lastKey) {
        lastKey = key;
        onUpdateRef.current?.({ score: [...sim.score], pens: sim.pens ? [...sim.pens] : null, minute: sim.minute, done: sim.done, idx: sim.playIdx });
        setRoster(buildRoster(sim));
        setProgress({ idx: sim.playIdx, total: Math.max(1, sim.totalPlays), minute: sim.minute, marks: markers(src) });
      }
      if (sim.caption !== lastCaption) {
        lastCaption = sim.caption;
        setCaption(sim.caption);
      }
      if (sim.pauseRequested) {
        // troca de tempo (intervalo, prorrogação, pênaltis): pausa e espera o usuário retomar
        sim.pauseRequested = false;
        setPlaying(false);
      }
      if (sim.done) {
        // ao vivo multiplayer: pode ser só o buffer de jogadas tendo acabado, não o fim real da partida;
        // nesse caso não mostra "Fim de jogo" e espera o pai chamar resumeFrom quando chegarem mais jogadas.
        if (liveFinishedRef.current) setFinished(true);
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // a fonte é a mesma durante a partida; recria a simulação só em replay/seek
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, runKey]);

  const restart = (seekTo: number | null = null) => {
    seekRef.current = seekTo;
    setFinished(false);
    setPlaying(true);
    setRunKey((k) => k + 1);
  };

  const seek = (idx: number) => {
    const sim = simRef.current;
    if (!sim) return;
    if (idx > sim.playIdx && !sim.done) sim.fastForward(idx);
    else restart(idx);
  };

  useImperativeHandle(ref, () => ({ resumeFrom: (idx: number) => restart(idx) }));

  if (!src.plays.length && !source?.advance) {
    return <p className="muted">A animação só está disponível para partidas simuladas no modo lance a lance.</p>;
  }

  const maxMinute = Math.max(90, progress.minute, ...progress.marks.map((m) => m.minute));

  return (
    <div className="pitch-view">
      <div className={`pitch-stage ${tilt ? "tilt" : ""}`}>
        <canvas ref={canvasRef} width={CW} height={CH} />
        {finished && (
          <div className="pitch-overlay">
            <div className="final">Fim de jogo</div>
            <div className="controls">
              <button className="btn-secondary" onClick={() => restart()}>⟲ Reiniciar</button>
              {onClose && <button className="btn-primary" onClick={onClose}>■ Encerrar</button>}
            </div>
          </div>
        )}
      </div>
      <div className="pitch-caption">{caption || "\u00a0"}</div>

      <div className="timeline-bar" title="Clique para ir a um momento do jogo">
        <div className="timeline-fill" style={{ width: `${(progress.minute / maxMinute) * 100}%` }} />
        {[45, 90, 105].filter((m) => m < maxMinute).map((m) => (
          <div key={m} className="timeline-tick" style={{ left: `${(m / maxMinute) * 100}%` }} />
        ))}
        {progress.marks.map((m) => (
          <button
            key={m.idx}
            className={`timeline-mark ${m.side}`}
            style={{ left: `${(Math.floor(m.minute) / maxMinute) * 100}%` }}
            title={`${fmtMinute(m.minute)} – rever lance`}
            onClick={() => seek(Math.max(0, m.idx - 6))}
          >
            {m.icon}
          </button>
        ))}
      </div>

      <div className="pitch-controls">
        {finished ? (
          <>
            <button className="btn-secondary" onClick={() => restart()}>⟲ Reiniciar</button>
            {onClose && <button className="btn-secondary" onClick={onClose}>■ Encerrar</button>}
          </>
        ) : (
          <>
            <button className="btn-secondary" onClick={() => setPlaying((p) => !p)}>{playing ? "⏸ Pausar" : "▶ Continuar"}</button>
            <button className="btn-secondary" onClick={() => restart()}>⟲ Recomeçar</button>
            <button
              className="btn-secondary"
              onClick={() => {
                const sim = simRef.current;
                if (!sim) return;
                const next = sim.nextHighlight();
                if (next > 0) sim.fastForward(next - 4);
              }}
            >
              ⏭ Próximo lance perigoso
            </button>
          </>
        )}
        <span className="muted small">Velocidade:</span>
        {SPEEDS.map((s) => (
          <button key={s} className={`btn-secondary ${s === speed ? "active" : ""}`} onClick={() => setSpeed(s)}>
            {s}x
          </button>
        ))}
        <button className={`btn-secondary ${follow ? "active" : ""}`} onClick={() => setFollow((f) => !f)}>🎥 Seguir bola</button>
        <button className={`btn-secondary ${tilt ? "active" : ""}`} onClick={() => setTilt((t) => !t)}>🧊 3D</button>
        <button className={`btn-secondary ${soundOn ? "active" : ""}`} onClick={() => setSoundOn((s) => !s)}>{soundOn ? "🔊 Som" : "🔇 Som"}</button>
      </div>

      <div className="live-roster">
        {(["home", "away"] as const).map((side) => (
          <div key={side} className="roster-col">
            <h4>{side === "home" ? result.home.name : result.away.name}</h4>
            {roster[side].map((p) => (
              <div key={p.id} className="roster-row">
                <span className="num">{p.number}</span>
                <span className="nm">{p.name}</span>
                <div className="energy wide" title={`Energia ${p.energy}%`}>
                  <div style={{ width: `${p.energy}%`, background: p.energy > 70 ? "#4ade80" : p.energy > 50 ? "#facc15" : "#f87171" }} />
                </div>
                <span className="muted small">{p.energy}%</span>
              </div>
            ))}
            {roster.subs
              .filter((x) => x.side === side)
              .map((x, i) => (
                <div key={i} className="muted small">
                  🔁 {fmtMinute(x.minute)} {x.out} ⇢ {x.in}
                </div>
              ))}
          </div>
        ))}
      </div>
    </div>
  );
});

export default PitchView;

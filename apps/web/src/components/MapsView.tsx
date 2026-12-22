"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { MatchResult, Side } from "@seja/engine";
import { HEAT_COLS, HEAT_ROWS, L, PitchSim, W } from "./pitchSim";

const S = 6;

function pitchLines(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#1f6f3a";
  ctx.fillRect(0, 0, L * S, W * S);
  ctx.strokeStyle = "rgba(255,255,255,.6)";
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, L * S - 1, W * S - 1);
  ctx.beginPath();
  ctx.moveTo((L / 2) * S, 0);
  ctx.lineTo((L / 2) * S, W * S);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc((L / 2) * S, (W / 2) * S, 9.15 * S, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeRect(0, (W / 2 - 20.16) * S, 16.5 * S, 40.32 * S);
  ctx.strokeRect((L - 16.5) * S, (W / 2 - 20.16) * S, 16.5 * S, 40.32 * S);
}

/** Mapa de calor por jogador e rede de passes por time (ambos atacando para a direita). */
export default function MapsView({ result }: { result: MatchResult }) {
  const maps = useMemo(() => PitchSim.computeMaps(result), [result]);
  const [side, setSide] = useState<Side>("home");
  const team = side === "home" ? result.home : result.away;
  const [playerId, setPlayerId] = useState("");
  const heatRef = useRef<HTMLCanvasElement>(null);
  const netRef = useRef<HTMLCanvasElement>(null);
  const players = team.players;
  const selected = players.find((p) => p.id === playerId) ?? players[0];

  useEffect(() => {
    const ctx = heatRef.current?.getContext("2d");
    if (!ctx || !selected) return;
    pitchLines(ctx);
    const grid = maps.heat.get(selected.id);
    if (!grid) return;
    const max = Math.max(1, ...grid);
    const cw = (L * S) / HEAT_COLS;
    const ch = (W * S) / HEAT_ROWS;
    for (let y = 0; y < HEAT_ROWS; y++) {
      for (let x = 0; x < HEAT_COLS; x++) {
        const v = grid[y * HEAT_COLS + x] / max;
        if (v < 0.03) continue;
        const hue = 60 - v * 60;
        ctx.fillStyle = `hsla(${hue}, 100%, 50%, ${0.15 + v * 0.6})`;
        ctx.beginPath();
        ctx.ellipse(x * cw + cw / 2, y * ch + ch / 2, cw * 0.9, ch * 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [maps, selected]);

  useEffect(() => {
    const ctx = netRef.current?.getContext("2d");
    if (!ctx) return;
    pitchLines(ctx);
    // posição média de cada jogador = centro de massa do mapa de calor
    const avg = new Map<string, { x: number; y: number; n: number }>();
    for (const p of players) {
      const grid = maps.heat.get(p.id);
      if (!grid) continue;
      let sx = 0;
      let sy = 0;
      let n = 0;
      grid.forEach((v, i) => {
        sx += ((i % HEAT_COLS) + 0.5) * v;
        sy += (Math.floor(i / HEAT_COLS) + 0.5) * v;
        n += v;
      });
      if (n) avg.set(p.id, { x: (sx / n) * ((L * S) / HEAT_COLS), y: (sy / n) * ((W * S) / HEAT_ROWS), n });
    }
    const links = [...maps.passLinks.entries()].filter(([k]) => avg.has(k.split("|")[0]) && avg.has(k.split("|")[1]));
    const maxLink = Math.max(1, ...links.map(([, v]) => v));
    for (const [k, v] of links) {
      if (v < 2) continue;
      const [a, b] = k.split("|").map((id) => avg.get(id)!);
      ctx.strokeStyle = `rgba(255,255,255,${0.15 + (v / maxLink) * 0.7})`;
      ctx.lineWidth = 1 + (v / maxLink) * 7;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (const p of players) {
      const a = avg.get(p.id);
      if (!a) continue;
      ctx.fillStyle = team.colors.primary;
      ctx.strokeStyle = team.colors.secondary;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(a.x, a.y, p.started ? 11 : 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = team.colors.secondary;
      ctx.font = "bold 11px system-ui";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(p.number), a.x, a.y);
    }
  }, [maps, players, team]);

  return (
    <div>
      <div className="controls">
        <select value={side} onChange={(e) => { setSide(e.target.value as Side); setPlayerId(""); }}>
          <option value="home">{result.home.name}</option>
          <option value="away">{result.away.name}</option>
        </select>
        <span className="muted small">Os dois mapas mostram o time atacando para a direita.</span>
      </div>
      <div className="maps">
        <div>
          <h4>Rede de passes</h4>
          <canvas ref={netRef} width={L * S} height={W * S} />
          <p className="muted small">Círculo = posição média; linha mais grossa = mais passes trocados.</p>
        </div>
        <div>
          <h4>
            Mapa de calor ·{" "}
            <select value={selected?.id} onChange={(e) => setPlayerId(e.target.value)}>
              {players.map((p) => (
                <option key={p.id} value={p.id}>{p.number} · {p.name}</option>
              ))}
            </select>
          </h4>
          <canvas ref={heatRef} width={L * S} height={W * S} />
        </div>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { subOptions } from "@seja/engine/state";
import { MENTALITY_LABEL, POSITION_LABEL, overallAt, type DetailedMatch, type Side, type Tactics } from "@seja/engine";

const STYLES: Record<string, string> = {
  balanced: "Equilibrado",
  "tiki-taka": "Tiki-taka",
  counter: "Contra-ataque",
  "long-ball": "Bola longa",
  gegenpress: "Gegenpress",
};

/** Painel do treinador: substituições e mudanças táticas durante a partida ao vivo. */
export default function ManagerPanel({ engine, minute }: { engine: DetailedMatch; minute: number }) {
  const sides = (["home", "away"] as const).filter((s) => engine.options.manual?.[s]);
  const [side, setSide] = useState<Side>(sides[0] ?? "home");
  const [outId, setOutId] = useState("");
  const [inId, setInId] = useState("");
  const [msg, setMsg] = useState("");
  const [, force] = useState(0);

  if (!sides.length) return null;
  const t = engine.team(side);
  const onField = t.players.filter((p) => p.onPitch);
  const benchPlayers = subOptions(t);
  const tactics = t.tactics;

  const setTactics = (patch: Partial<Tactics>) => {
    engine.userTactics(side, { ...tactics, ...patch });
    force((n) => n + 1);
  };

  const sub = () => {
    const err = engine.userSubstitute(side, outId, inId);
    setMsg(err ?? "Substituição feita");
    if (!err) {
      setOutId("");
      setInId("");
    }
  };

  return (
    <div className="card manager">
      <div className="setup-head">
        <h3>📋 Você é o treinador</h3>
        {sides.length > 1 && (
          <select value={side} onChange={(e) => setSide(e.target.value as Side)}>
            {sides.map((s) => (
              <option key={s} value={s}>{engine.team(s).team.name}</option>
            ))}
          </select>
        )}
        <span className="muted small">
          {t.team.name} · substituições {t.subsUsed}/5 · minuto {Math.floor(minute)}
        </span>
      </div>
      <div className="manager-grid">
        <label>
          Mentalidade
          <select value={tactics.mentality} onChange={(e) => setTactics({ mentality: Number(e.target.value) as Tactics["mentality"] })}>
            {[-2, -1, 0, 1, 2].map((m) => (
              <option key={m} value={m}>{MENTALITY_LABEL[m]}</option>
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
          Linha
          <select value={tactics.defensiveLine} onChange={(e) => setTactics({ defensiveLine: e.target.value as Tactics["defensiveLine"] })}>
            <option value="low">Baixa</option>
            <option value="medium">Média</option>
            <option value="high">Alta</option>
          </select>
        </label>
        <label>
          Estilo
          <select value={tactics.style ?? "balanced"} onChange={(e) => setTactics({ style: e.target.value as Tactics["style"] })}>
            {Object.entries(STYLES).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="manager-sub">
        <select value={outId} onChange={(e) => setOutId(e.target.value)}>
          <option value="">Sai…</option>
          {onField.map((p) => (
            <option key={p.player.id} value={p.player.id}>
              {POSITION_LABEL[p.slot]} {p.player.name} · {Math.round(p.energy)}% · nota {p.rating.toFixed(1)}
            </option>
          ))}
        </select>
        <select value={inId} onChange={(e) => setInId(e.target.value)}>
          <option value="">Entra…</option>
          {benchPlayers.map((p) => {
            const slot = onField.find((x) => x.player.id === outId)?.slot ?? p.player.position;
            return (
              <option key={p.player.id} value={p.player.id}>
                {POSITION_LABEL[p.player.position]} {p.player.name} · OVR {overallAt(p.player, slot)}
              </option>
            );
          })}
        </select>
        <button className="btn-primary" disabled={!outId || !inId || t.subsUsed >= 5} onClick={sub}>
          🔁 Substituir
        </button>
        {msg && <span className="muted small">{msg}</span>}
      </div>
      <p className="muted small">As mudanças valem a partir do próximo lance simulado.</p>
    </div>
  );
}

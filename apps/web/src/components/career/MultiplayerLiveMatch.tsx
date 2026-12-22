"use client";

import { useEffect, useState } from "react";
import type { MatchResult } from "@seja/engine";
import { careerApi } from "@/lib/career-api";
import MatchReport from "../MatchReport";

export default function MultiplayerLiveMatch({ liveId, onFinished }: { liveId: string; onFinished: (result: MatchResult) => void }) {
  const [live, setLive] = useState<Awaited<ReturnType<typeof careerApi.live>> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let plays = 0;
    const tick = async () => {
      try {
        await careerApi.heartbeatLive(liveId);
        const current = await careerApi.live(liveId);
        if (!active) return;
        setLive(current);
        if (current.state === "live") {
          const update = await careerApi.pollLive(liveId, plays, 1);
          plays += update.plays.length;
          if (update.finished) onFinished(current.snapshot);
        }
        if (current.state === "finished") onFinished(current.snapshot);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "A conexão com a partida falhou");
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 1_500);
    return () => { active = false; window.clearInterval(timer); };
  }, [liveId, onFinished]);
  if (error) return <div className="card"><p className="error">{error}</p></div>;
  if (!live) return <div className="card"><p className="muted">Conectando à partida…</p></div>;
  const result = live.snapshot;
  const starters = live.manager.players.filter((player) => player.onPitch);
  const reserves = live.manager.players.filter((player) => !player.onPitch && player.available);
  return (
    <div>
      <div className="card controls">
        <b>{result.home.name} {result.home.stats.goals} × {result.away.stats.goals} {result.away.name}</b>
        <span className="tag">{live.state === "paused" ? "Pausada" : live.state === "finished" ? "Encerrada" : "Ao vivo"}</span>
        {live.state === "live" && <button className="btn-secondary" onClick={() => void careerApi.pauseLive(liveId)}>Pausar</button>}
        {live.state === "paused" && live.canResume && <button className="btn-primary" onClick={() => void careerApi.resumeLive(liveId)}>Retomar</button>}
        {Object.values(live.presence).some((presence) => presence.disconnectedAt) && <span className="muted small">Rival assumido pela IA.</span>}
      </div>
      {live.state === "live" && (
        <div className="card controls">
          <span className="muted small">Tática</span>
          <button className="btn-secondary" onClick={() => void careerApi.liveTactics(liveId, { mentality: Math.max(-2, live.manager.tactics.mentality - 1) as -2 | -1 | 0 | 1 | 2 })}>Mais defensivo</button>
          <button className="btn-secondary" onClick={() => void careerApi.liveTactics(liveId, { mentality: Math.min(2, live.manager.tactics.mentality + 1) as -2 | -1 | 0 | 1 | 2 })}>Mais ofensivo</button>
          {starters.slice(0, 1).map((out) => reserves.slice(0, 1).map((inn) => (
            <button key={`${out.id}-${inn.id}`} className="btn-secondary" onClick={() => void careerApi.liveSubstitute(liveId, out.id, inn.id)}>
              Substituir {out.name} por {inn.name}
            </button>
          )))}
        </div>
      )}
      <MatchReport result={result} summary />
    </div>
  );
}

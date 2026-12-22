"use client";

import { useEffect, useState } from "react";
import type { MatchResult } from "@seja/engine";
import { careerApi } from "@/lib/career-api";
import MatchReport from "../MatchReport";
import SubPicker from "../SubPicker";

export default function MultiplayerLiveMatch({ liveId, onFinished }: { liveId: string; onFinished: (result: MatchResult) => void }) {
  const [live, setLive] = useState<Awaited<ReturnType<typeof careerApi.live>> | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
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
  const toSubPlayer = (player: (typeof live.manager.players)[number]) => ({ ...player, ovr: () => player.ovr });
  const starters = live.manager.players.filter((player) => player.onPitch).map(toSubPlayer);
  const reserves = live.manager.players.filter((player) => !player.onPitch && player.available).map(toSubPlayer);
  const substitute = (outId: string, inId: string) =>
    void careerApi
      .liveSubstitute(liveId, outId, inId)
      .then(() => setMessage("Substituição feita"))
      .catch((reason: unknown) => setMessage(reason instanceof Error ? reason.message : "Não foi possível substituir"));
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
          {message && <span className="muted small">{message}</span>}
          <SubPicker onField={starters} bench={reserves} disabled={live.manager.subsUsed >= 5} onSub={substitute} />
        </div>
      )}
      <MatchReport result={result} summary />
    </div>
  );
}

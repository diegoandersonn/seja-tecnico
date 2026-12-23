"use client";

import { useEffect, useRef, useState } from "react";
import type { MatchResult, PlayAction } from "@seja/engine";
import { careerApi } from "@/lib/career-api";
import PitchView, { type LiveState, type PitchViewHandle } from "../PitchView";
import SubPicker from "../SubPicker";

export default function MultiplayerLiveMatch({ liveId, onFinished }: { liveId: string; onFinished: (result: MatchResult) => void }) {
  const [live, setLive] = useState<Awaited<ReturnType<typeof careerApi.live>> | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [liveFinished, setLiveFinished] = useState(false);
  /** jogada em que a animação travou esperando mais jogadas (null = rodando normalmente) */
  const [stalledAt, setStalledAt] = useState<number | null>(null);
  // escalação/cores iniciais: fica estável durante toda a partida, para não reiniciar o PitchView a cada sondagem
  const resultRef = useRef<MatchResult | null>(null);
  // buffer de jogadas alimentado pela sondagem; sempre o mesmo objeto, só cresce
  const sourceRef = useRef<{ plays: PlayAction[] }>({ plays: [] });
  const fetchedRef = useRef(0);
  const pitchRef = useRef<PitchViewHandle>(null);

  useEffect(() => {
    let active = true;
    const tick = async () => {
      try {
        await careerApi.heartbeatLive(liveId);
        const current = await careerApi.live(liveId);
        if (!active) return;
        setLive(current);
        if (!resultRef.current) {
          resultRef.current = current.snapshot;
          // semeia o buffer com o que o motor já tiver (reconexão, ou partida pausada desde o início)
          sourceRef.current.plays = [...(current.snapshot.plays ?? [])];
          fetchedRef.current = sourceRef.current.plays.length;
        }
        if (current.state === "live") {
          const update = await careerApi.pollLive(liveId, fetchedRef.current, 2);
          if (!active) return;
          if (update.plays.length) {
            sourceRef.current.plays.push(...update.plays);
            fetchedRef.current += update.plays.length;
          }
          if (update.finished) {
            setLiveFinished(true);
            onFinished(current.snapshot);
          }
        }
        if (current.state === "finished") {
          setLiveFinished(true);
          onFinished(current.snapshot);
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "A conexão com a partida falhou");
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 1_500);
    return () => { active = false; window.clearInterval(timer); };
  }, [liveId, onFinished]);

  // retoma a animação quando ela trava por falta de jogadas no buffer, assim que chegam mais (ou a partida termina de verdade)
  useEffect(() => {
    if (stalledAt === null) return;
    if (liveFinished || sourceRef.current.plays.length > stalledAt) {
      pitchRef.current?.resumeFrom(stalledAt);
      setStalledAt(null);
    }
  }, [stalledAt, liveFinished, live]);

  if (error) return <div className="card"><p className="error">{error}</p></div>;
  if (!live || !resultRef.current) return <div className="card"><p className="muted">Conectando à partida…</p></div>;
  const result = resultRef.current;
  const toSubPlayer = (player: (typeof live.manager.players)[number]) => ({ ...player, ovr: () => player.ovr });
  const starters = live.manager.players.filter((player) => player.onPitch).map(toSubPlayer);
  const reserves = live.manager.players.filter((player) => !player.onPitch && player.available).map(toSubPlayer);
  const substitute = (outId: string, inId: string) =>
    void careerApi
      .liveSubstitute(liveId, outId, inId)
      .then(() => setMessage("Substituição feita"))
      .catch((reason: unknown) => setMessage(reason instanceof Error ? reason.message : "Não foi possível substituir"));
  const handlePitchUpdate = (state: LiveState) => setStalledAt(state.done ? state.idx : null);

  return (
    <div>
      <div className="card controls">
        <b>{result.home.name} {live.snapshot.home.stats.goals} × {live.snapshot.away.stats.goals} {result.away.name}</b>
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
          <SubPicker formation={live.manager.tactics.formation} onField={starters} bench={reserves} disabled={live.manager.subsUsed >= 5} onSub={substitute} />
        </div>
      )}
      <div className="card">
        {sourceRef.current.plays.length ? (
          <PitchView ref={pitchRef} result={result} source={sourceRef.current} onUpdate={handlePitchUpdate} liveFinished={liveFinished} />
        ) : (
          <p className="muted">Carregando a partida…</p>
        )}
      </div>
    </div>
  );
}

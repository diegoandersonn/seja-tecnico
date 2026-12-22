"use client";

import { useState } from "react";
import { DetailedMatch, simulateMatch, type MatchOptions, type MatchResult, type MatchSetup, type SimulationMode } from "@seja/engine";
import MatchReport from "./MatchReport";

export interface PreparedMatch {
  home: MatchSetup;
  away: MatchSetup;
  options: MatchOptions;
  seed: number;
}

/** Joga uma partida já preparada: ao vivo (lance a lance) ou direto (estatístico). */
export function playNow(p: PreparedMatch, mode: SimulationMode): MatchResult {
  return simulateMatch(p.home, p.away, mode, p.seed, p.options);
}

export function LiveMatch({ prepared, onFinished, onExit }: { prepared: PreparedMatch; onFinished: (r: MatchResult) => void; onExit?: () => void }) {
  const [engine] = useState(() => new DetailedMatch(prepared.home, prepared.away, prepared.seed, prepared.options));
  const [initial] = useState(() => engine.snapshot());
  return <MatchReport result={initial} engine={engine} onFinished={onFinished} onExit={onExit} />;
}

export function describeOptions(o?: MatchOptions) {
  if (!o) return "";
  const w = { clear: "☀️ Tempo bom", rain: "🌧️ Chuva", heat: "🔥 Calor", cold: "❄️ Frio" }[o.weather ?? "clear"];
  const parts = [w];
  if (o.heavyPitch) parts.push("gramado pesado");
  if (o.referee) parts.push(`árbitro ${o.referee.name} (rigor ${o.referee.strictness}/5)`);
  return parts.join(" · ");
}

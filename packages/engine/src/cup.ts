import { applyAftermath, emptyStatus, seasonRng, summarize, tickStatus, type MatchSummary, type SquadStatus } from "./season";
import type { MatchResult, MatchSetup, SimulationMode, TeamData } from "./types";

export interface CupTie {
  homeId: string | null;
  awayId: string | null;
  summary?: MatchSummary;
  winnerId?: string;
}

export interface CupRound {
  name: string;
  ties: CupTie[];
}

export interface CupState {
  kind: "cup";
  mode: SimulationMode;
  seed: number;
  rngCalls: number;
  rounds: CupRound[];
  current: number;
  status: Record<string, SquadStatus>;
  championId?: string;
}

export function roundName(ties: number) {
  if (ties === 1) return "Final";
  if (ties === 2) return "Semifinal";
  if (ties === 4) return "Quartas de final";
  if (ties === 8) return "Oitavas de final";
  return `Fase de ${ties * 2}`;
}

function resolveByes(round: CupRound) {
  for (const t of round.ties) {
    if (!t.winnerId && (!t.homeId || !t.awayId)) t.winnerId = (t.homeId ?? t.awayId) ?? undefined;
  }
}

/** Mata-mata em jogo único, com prorrogação e pênaltis. Times sobrando recebem folga (bye). */
export function newCup(teams: TeamData[], mode: SimulationMode, seed: number): CupState {
  const state: CupState = { kind: "cup", mode, seed, rngCalls: 0, rounds: [], current: 0, status: Object.fromEntries(teams.map((t) => [t.id, emptyStatus(t)])) };
  const rng = seasonRng(state);
  const ids = teams.map((t) => t.id).sort(() => rng() - 0.5);
  let size = 1;
  while (size < ids.length) size *= 2;
  const slots: (string | null)[] = [...ids];
  // folgas distribuídas entre os confrontos
  for (let i = ids.length; i < size; i++) slots.splice((i - ids.length) * 2 + 1, 0, null);
  const ties: CupTie[] = [];
  for (let i = 0; i < size; i += 2) ties.push({ homeId: slots[i], awayId: slots[i + 1] });
  const first = { name: roundName(ties.length), ties };
  resolveByes(first);
  state.rounds.push(first);
  advanceIfDone(state);
  return state;
}

function advanceIfDone(state: CupState) {
  const round = state.rounds[state.current];
  if (!round || !round.ties.every((t) => t.winnerId)) return;
  for (const id of Object.keys(state.status)) tickStatus(state.status[id]);
  if (round.ties.length === 1) {
    state.championId = round.ties[0].winnerId;
    state.current++;
    return;
  }
  const winners = round.ties.map((t) => t.winnerId!);
  const ties: CupTie[] = [];
  for (let i = 0; i < winners.length; i += 2) ties.push({ homeId: winners[i], awayId: winners[i + 1] });
  const next = { name: roundName(ties.length), ties };
  resolveByes(next);
  state.rounds.push(next);
  state.current++;
  advanceIfDone(state);
}

export function recordCupResult(state: CupState, setups: Map<string, MatchSetup>, tie: CupTie, r: MatchResult) {
  const rng = seasonRng(state);
  tie.summary = summarize(r);
  const w = tie.summary.winner ?? "home";
  tie.winnerId = w === "home" ? tie.homeId! : tie.awayId!;
  applyAftermath(state.status[r.home.teamId], setups.get(r.home.teamId)!.team, r.home, rng);
  applyAftermath(state.status[r.away.teamId], setups.get(r.away.teamId)!.team, r.away, rng);
  advanceIfDone(state);
}

export function cupFinished(state: CupState) {
  return !!state.championId;
}

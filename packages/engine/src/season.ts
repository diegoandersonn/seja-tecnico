import { createRng, randInt, type Rng } from "./rng";
import { FORMATIONS, overallAt } from "./ratings";
import { energyFactor } from "./state";
import { roundRobin, type LeaguePlayerStat, type LeagueRow } from "./league";
import type { MatchOptions, MatchResult, MatchSetup, SimulationMode, TeamData, Weather } from "./types";

/** Situação do elenco entre jogos: condição física, lesões, cartões e suspensões. */
export interface SquadStatus {
  condition: Record<string, number>;
  /** jogos restantes fora por lesão */
  injured: Record<string, number>;
  yellows: Record<string, number>;
  /** jogos restantes de suspensão */
  suspended: Record<string, number>;
}

export interface MatchSummary {
  homeId: string;
  awayId: string;
  score: [number, number];
  penalties?: [number, number];
  extraTime?: boolean;
  winner: "home" | "away" | null;
  xg: [number, number];
  /** Resultado completo, sem as jogadas da animação (para caber no armazenamento local). */
  result: MatchResult;
}

export interface Fixture {
  homeId: string;
  awayId: string;
  summary?: MatchSummary;
}

export interface SeasonState {
  kind: "league";
  mode: SimulationMode;
  seed: number;
  rngCalls: number;
  teamIds: string[];
  rounds: Fixture[][];
  current: number;
  table: LeagueRow[];
  players: LeaguePlayerStat[];
  status: Record<string, SquadStatus>;
}

const RECOVERY_PER_ROUND = 32;
export const YELLOW_LIMIT = 3;

export function emptyStatus(team: TeamData): SquadStatus {
  return {
    condition: Object.fromEntries(team.players.map((p) => [p.id, 100])),
    injured: {},
    yellows: {},
    suspended: {},
  };
}

/**
 * Lesionados e suspensos. Suspensões podem ser por competição (chave "competição|jogador"):
 * com `compId`, só contam as daquela competição; sem, contam todas.
 */
export function unavailable(status: SquadStatus | undefined, compId?: string): Set<string> {
  if (!status) return new Set();
  const susp = Object.entries(status.suspended)
    .filter(([k, n]) => n > 0 && (!k.includes("|") || compId === undefined || k.startsWith(`${compId}|`)))
    .map(([k]) => (k.includes("|") ? k.split("|")[1] : k));
  return new Set([...Object.entries(status.injured).filter(([, n]) => n > 0).map(([id]) => id), ...susp]);
}

/** Suspensões e amarelos de um jogador, por competição ("" = sem competição definida). */
export function cardsOf(status: SquadStatus | undefined, playerId: string) {
  const pick = (rec: Record<string, number> | undefined) =>
    Object.entries(rec ?? {})
      .filter(([k, n]) => n > 0 && (k === playerId || k.endsWith(`|${playerId}`)))
      .map(([k, n]) => ({ comp: k.includes("|") ? k.split("|")[0] : "", n }));
  return { suspended: pick(status?.suspended), yellows: pick(status?.yellows) };
}

/**
 * Pós-jogo por competição (carreira): quem estava fora cumpre um jogo; depois entram
 * as novas lesões (1 a 3 jogos), vermelhos (1 jogo) e o 3º amarelo na competição (1 jogo).
 */
export function serveAndApply(status: SquadStatus, team: TeamData, report: MatchResult["home"], rng: Rng, compId: string) {
  for (const k of Object.keys(status.injured)) if (--status.injured[k] <= 0) delete status.injured[k];
  for (const k of Object.keys(status.suspended)) {
    if (k.includes("|") && !k.startsWith(`${compId}|`)) continue;
    if (--status.suspended[k] <= 0) delete status.suspended[k];
  }
  for (const p of team.players) {
    const played = report.players.find((x) => x.id === p.id);
    status.condition[p.id] = Math.min(100, (played ? played.energy : status.condition[p.id] ?? 100) + RECOVERY_PER_ROUND);
    if (!played) continue;
    if (played.injured) status.injured[p.id] = randInt(rng, 1, 3);
    const key = `${compId}|${p.id}`;
    if (played.red) status.suspended[key] = 1;
    else if (played.yellow > 0) {
      status.yellows[key] = (status.yellows[key] ?? 0) + 1;
      if (status.yellows[key] >= YELLOW_LIMIT) {
        status.yellows[key] = 0;
        status.suspended[key] = 1;
      }
    }
  }
}

/**
 * Escalação com rodízio: tira lesionados e suspensos e pesa a condição física,
 * mantendo o titular preferido quando está disponível e descansado.
 */
export function rotatedSetup(setup: MatchSetup, status?: SquadStatus, compId?: string): MatchSetup {
  if (!status) return setup;
  const out = unavailable(status, compId);
  const slots = FORMATIONS[setup.tactics.formation];
  const byId = new Map(setup.team.players.map((p) => [p.id, p]));
  const used = new Set<string>();
  const lineup: string[] = new Array(slots.length).fill("");
  const cond = (id: string) => status.condition[id] ?? 100;

  slots.forEach((slot, i) => {
    const preferred = setup.lineup[i];
    if (preferred && !out.has(preferred) && cond(preferred) >= 72 && !used.has(preferred)) {
      lineup[i] = preferred;
      used.add(preferred);
    }
  });
  slots.forEach((slot, i) => {
    if (lineup[i]) return;
    let best = "";
    let bestScore = -1;
    for (const p of setup.team.players) {
      if (used.has(p.id) || out.has(p.id)) continue;
      const s = overallAt(p, slot) * energyFactor(cond(p.id));
      if (s > bestScore) {
        bestScore = s;
        best = p.id;
      }
    }
    if (!best) best = setup.lineup[i];
    lineup[i] = best;
    used.add(best);
  });
  // o elenco precisa estar íntegro: se faltar alguém, mantém o original
  if (lineup.some((id) => !byId.has(id))) return setup;
  const team: TeamData = { ...setup.team, players: setup.team.players.filter((p) => !out.has(p.id) || lineup.includes(p.id)) };
  return { ...setup, team, lineup };
}

export function matchOptionsFor(statusH: SquadStatus | undefined, statusA: SquadStatus | undefined, rng: Rng, extra: MatchOptions = {}): MatchOptions {
  const weathers: Weather[] = ["clear", "clear", "clear", "rain", "heat", "cold"];
  const refs = ["Anderson Daronco", "Wilton Sampaio", "Raphael Claus", "Pierluigi Collina", "Howard Webb", "Néstor Pitana"];
  return {
    homeAdvantage: true,
    weather: weathers[Math.floor(rng() * weathers.length)],
    heavyPitch: rng() < 0.12,
    referee: { name: refs[Math.floor(rng() * refs.length)], strictness: randInt(rng, 1, 5) },
    condition: { ...(statusH?.condition ?? {}), ...(statusA?.condition ?? {}) },
    ...extra,
  };
}

/** Atualiza condição, lesões e cartões depois de um jogo. */
export function applyAftermath(status: SquadStatus, team: TeamData, report: MatchResult["home"], rng: Rng) {
  for (const p of team.players) {
    const played = report.players.find((x) => x.id === p.id);
    const before = status.condition[p.id] ?? 100;
    const after = played ? played.energy : before;
    status.condition[p.id] = Math.min(100, after + RECOVERY_PER_ROUND);
    // +1 porque o contador baixa ao fim desta mesma rodada
    if (played?.injured) status.injured[p.id] = randInt(rng, 1, 4) + 1;
    if (played?.red) status.suspended[p.id] = (status.suspended[p.id] ?? 0) + 2;
    else if (played && played.yellow > 0) {
      status.yellows[p.id] = (status.yellows[p.id] ?? 0) + 1;
      if (status.yellows[p.id] >= YELLOW_LIMIT) {
        status.yellows[p.id] = 0;
        status.suspended[p.id] = (status.suspended[p.id] ?? 0) + 2;
      }
    }
  }
}

/** Passa uma rodada: diminui lesões e suspensões de quem ficou de fora. */
export function tickStatus(status: SquadStatus) {
  for (const k of ["injured", "suspended"] as const) {
    for (const [id, n] of Object.entries(status[k])) {
      if (n <= 1) delete status[k][id];
      else status[k][id] = n - 1;
    }
  }
}

export function stripPlays(r: MatchResult): MatchResult {
  return { ...r, plays: undefined, benches: undefined };
}

export function summarize(r: MatchResult): MatchSummary {
  return {
    homeId: r.home.teamId,
    awayId: r.away.teamId,
    score: [r.home.stats.goals, r.away.stats.goals],
    penalties: r.penalties,
    extraTime: r.extraTime,
    winner: r.winner ?? (r.home.stats.goals > r.away.stats.goals ? "home" : r.away.stats.goals > r.home.stats.goals ? "away" : null),
    xg: [r.home.stats.xg, r.away.stats.xg],
    result: stripPlays(r),
  };
}

function emptyRow(t: TeamData): LeagueRow {
  return { teamId: t.id, name: t.name, shortName: t.shortName, colors: t.colors, played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, xgFor: 0, xgAgainst: 0, points: 0, form: [] };
}

export function sortTable(rows: LeagueRow[]) {
  return [...rows].sort(
    (a, b) =>
      b.points - a.points || b.wins - a.wins || b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor || a.name.localeCompare(b.name),
  );
}

export function newSeason(teams: TeamData[], mode: SimulationMode, seed: number, doubleRound = true): SeasonState {
  const rounds = roundRobin(teams.map((t) => t.id), doubleRound).map((r) => r.map(([homeId, awayId]) => ({ homeId, awayId })));
  return {
    kind: "league",
    mode,
    seed,
    rngCalls: 0,
    teamIds: teams.map((t) => t.id),
    rounds,
    current: 0,
    table: teams.map(emptyRow),
    players: [],
    status: Object.fromEntries(teams.map((t) => [t.id, emptyStatus(t)])),
  };
}

/** Gerador determinístico retomável: avança a seed pelo número de chamadas já feitas. */
export function seasonRng(state: { seed: number; rngCalls: number }): Rng {
  const base = createRng(state.seed);
  for (let i = 0; i < state.rngCalls; i++) base();
  return () => {
    state.rngCalls++;
    return base();
  };
}

/** Prepara a partida de uma rodada (escalação com rodízio, condição física, clima e árbitro). */
export function prepareFixture(state: SeasonState | { status: Record<string, SquadStatus>; seed: number; rngCalls: number }, setups: Map<string, MatchSetup>, f: Fixture, extra: MatchOptions = {}) {
  const rng = seasonRng(state);
  const h = rotatedSetup(setups.get(f.homeId)!, state.status[f.homeId]);
  const a = rotatedSetup(setups.get(f.awayId)!, state.status[f.awayId]);
  const options = matchOptionsFor(state.status[f.homeId], state.status[f.awayId], rng, extra);
  const seed = Math.floor(rng() * 2 ** 31);
  return { home: h, away: a, options, seed };
}

/** Registra o resultado de uma partida da rodada atual. */
export function recordLeagueResult(state: SeasonState, setups: Map<string, MatchSetup>, f: Fixture, r: MatchResult) {
  const rng = seasonRng(state);
  f.summary = summarize(r);
  const rows = new Map(state.table.map((x) => [x.teamId, x]));
  const players = new Map(state.players.map((p) => [p.playerId, p]));
  for (const [rep, gf, ga, xf, xa] of [
    [r.home, r.home.stats.goals, r.away.stats.goals, r.home.stats.xg, r.away.stats.xg],
    [r.away, r.away.stats.goals, r.home.stats.goals, r.away.stats.xg, r.home.stats.xg],
  ] as const) {
    const row = rows.get(rep.teamId)!;
    row.played++;
    row.goalsFor += gf;
    row.goalsAgainst += ga;
    row.xgFor += xf;
    row.xgAgainst += xa;
    const res: LeagueRow["form"][number] = gf > ga ? "W" : gf === ga ? "D" : "L";
    if (res === "W") {
      row.wins++;
      row.points += 3;
    } else if (res === "D") {
      row.draws++;
      row.points++;
    } else row.losses++;
    row.form = [...row.form, res].slice(-5);
    for (const p of rep.players) {
      const st = players.get(p.id) ?? { playerId: p.id, name: p.name, teamShortName: rep.shortName, goals: 0, assists: 0, apps: 0, ratingSum: 0 };
      st.goals += p.goals;
      st.assists += p.assists;
      st.apps++;
      st.ratingSum += p.rating;
      players.set(p.id, st);
    }
    applyAftermath(state.status[rep.teamId], setups.get(rep.teamId)!.team, rep, rng);
  }
  state.table = sortTable([...rows.values()]);
  state.players = [...players.values()];
  const round = state.rounds[state.current];
  if (round && round.every((x) => x.summary)) {
    for (const id of state.teamIds) tickStatus(state.status[id]);
    state.current++;
  }
}

export function seasonFinished(state: SeasonState) {
  return state.current >= state.rounds.length;
}

import { createRng } from "./rng";
import { simulateMatch } from "./index";
import type { MatchResult, MatchSetup, SimulationMode } from "./types";

export interface LeagueRow {
  teamId: string;
  name: string;
  shortName: string;
  colors: { primary: string; secondary: string };
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  xgFor: number;
  xgAgainst: number;
  points: number;
  form: ("W" | "D" | "L")[];
}

export interface LeaguePlayerStat {
  playerId: string;
  name: string;
  teamShortName: string;
  goals: number;
  assists: number;
  apps: number;
  ratingSum: number;
}

export interface LeagueResult {
  mode: SimulationMode;
  rounds: { round: number; matches: MatchResult[] }[];
  table: LeagueRow[];
  players: LeaguePlayerStat[];
}

/** Tabela de rodadas pelo método do círculo (turno e, opcionalmente, returno). */
export function roundRobin(ids: string[], doubleRound: boolean): [string, string][][] {
  const list = [...ids];
  if (list.length % 2) list.push("__folga__");
  const n = list.length;
  const rounds: [string, string][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const matches: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a === "__folga__" || b === "__folga__") continue;
      matches.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(matches);
    list.splice(1, 0, list.pop()!);
  }
  if (doubleRound) rounds.push(...rounds.map((r) => r.map(([a, b]) => [b, a] as [string, string])));
  return rounds;
}

export function simulateLeague(setups: MatchSetup[], mode: SimulationMode, seed: number, doubleRound = true): LeagueResult {
  const rng = createRng(seed);
  const byId = new Map(setups.map((s) => [s.team.id, s]));
  const table = new Map<string, LeagueRow>(
    setups.map((s) => [
      s.team.id,
      {
        teamId: s.team.id,
        name: s.team.name,
        shortName: s.team.shortName,
        colors: s.team.colors,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        xgFor: 0,
        xgAgainst: 0,
        points: 0,
        form: [],
      },
    ]),
  );
  const players = new Map<string, LeaguePlayerStat>();

  const schedule = roundRobin(setups.map((s) => s.team.id), doubleRound);
  const rounds = schedule.map((fixtures, i) => {
    const matches = fixtures.map(([h, a]) => {
      const result = simulateMatch(byId.get(h)!, byId.get(a)!, mode, Math.floor(rng() * 2 ** 31));
      const hg = result.home.stats.goals;
      const ag = result.away.stats.goals;
      for (const [rep, gf, ga, xf, xa] of [
        [result.home, hg, ag, result.home.stats.xg, result.away.stats.xg],
        [result.away, ag, hg, result.away.stats.xg, result.home.stats.xg],
      ] as const) {
        const row = table.get(rep.teamId)!;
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
          const st = players.get(p.id) ?? {
            playerId: p.id,
            name: p.name,
            teamShortName: rep.shortName,
            goals: 0,
            assists: 0,
            apps: 0,
            ratingSum: 0,
          };
          st.goals += p.goals;
          st.assists += p.assists;
          st.apps++;
          st.ratingSum += p.rating;
          players.set(p.id, st);
        }
      }
      return result;
    });
    return { round: i + 1, matches };
  });

  const sorted = [...table.values()].sort(
    (a, b) =>
      b.points - a.points ||
      b.wins - a.wins ||
      b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst) ||
      b.goalsFor - a.goalsFor ||
      a.name.localeCompare(b.name),
  );

  return { mode, rounds, table: sorted, players: [...players.values()] };
}

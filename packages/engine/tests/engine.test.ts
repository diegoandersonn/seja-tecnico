import { describe, expect, it } from "vitest";
import { DetailedMatch, overall, simulateMatch, type MatchSetup, type SimulationMode } from "@seja/engine";
import { HISTORIC_TEAMS as DEFAULT_TEAMS } from "./fixtures/teams";
import { newSeason, prepareFixture, recordLeagueResult, seasonFinished } from "@seja/engine/season";
import { cupFinished, newCup, recordCupResult } from "@seja/engine/cup";
import { buyPlayer, endSeason, newCareer, sellPlayer } from "@seja/engine/career";

const setups: MatchSetup[] = DEFAULT_TEAMS.map((t) => ({ team: t, tactics: t.tactics, lineup: t.lineup }));
const byId = (id: string) => setups.find((s) => s.team.id === id)!;
const setupMap = new Map(setups.map((s) => [s.team.id, s]));

function averages(mode: SimulationMode, n: number) {
  const acc = { goals: 0, shots: 0, passes: 0, fouls: 0, draws: 0 };
  for (let i = 0; i < n; i++) {
    const h = setups[i % setups.length];
    const a = setups[(i + 1 + (i % 7)) % setups.length];
    if (h === a) continue;
    const r = simulateMatch(h, a, mode, i + 1);
    for (const s of [r.home.stats, r.away.stats]) {
      acc.goals += s.goals / 2 / n;
      acc.shots += s.shots / 2 / n;
      acc.passes += s.passes / 2 / n;
      acc.fouls += s.fouls / 2 / n;
    }
    if (r.home.stats.goals === r.away.stats.goals) acc.draws += 1 / n;
  }
  return acc;
}

describe("motor de partida", () => {
  it("é determinístico pela seed", () => {
    const a = simulateMatch(setups[0], setups[1], "detailed", 123);
    const b = simulateMatch(setups[0], setups[1], "detailed", 123);
    expect(a.home.stats).toEqual(b.home.stats);
    expect(a.events.map((e) => e.text)).toEqual(b.events.map((e) => e.text));
  });

  it.each(["detailed", "statistical"] as const)("mantém médias realistas no modo %s", (mode) => {
    const m = averages(mode, 300);
    expect(m.goals).toBeGreaterThan(1.0);
    expect(m.goals).toBeLessThan(2.1);
    expect(m.shots).toBeGreaterThan(9);
    expect(m.shots).toBeLessThan(18);
    expect(m.passes).toBeGreaterThan(330);
    expect(m.passes).toBeLessThan(650);
    expect(m.fouls).toBeGreaterThan(7);
    expect(m.fouls).toBeLessThan(16);
    expect(m.draws).toBeGreaterThan(0.1);
    expect(m.draws).toBeLessThan(0.38);
  });

  it("time mais forte vence mais vezes", () => {
    let wins = 0;
    let losses = 0;
    for (let s = 1; s <= 200; s++) {
      const r = simulateMatch(byId("real-madrid-2017"), byId("corinthians-2012"), "detailed", s, false);
      if (r.winner === "home") wins++;
      if (r.winner === "away") losses++;
    }
    expect(wins).toBeGreaterThan(losses * 3);
  });

  it("modo estatístico deriva o placar das finalizações", () => {
    let goals = 0;
    let xg = 0;
    for (let seed = 1; seed <= 1_000; seed++) {
      const r = simulateMatch(setups[0], setups[1], "statistical", seed);
      for (const stats of [r.home.stats, r.away.stats]) {
        expect(stats.goals).toBeLessThanOrEqual(stats.shotsOnTarget);
        expect(stats.shotsOnTarget + stats.shotsBlocked).toBeLessThanOrEqual(stats.shots);
        goals += stats.goals;
        xg += stats.xg;
      }
    }
    expect(Math.abs(goals - xg) / xg).toBeLessThan(0.1);
  });

  it.each(["detailed", "statistical"] as const)("mata-mata sempre tem vencedor (%s)", (mode) => {
    for (let s = 1; s <= 60; s++) {
      const r = simulateMatch(setups[2], setups[3], mode, s, { knockout: true });
      expect(r.winner).not.toBeNull();
      if (r.penalties) {
        expect(r.home.stats.goals).toBe(r.away.stats.goals);
        expect(r.penalties[0]).not.toBe(r.penalties[1]);
      }
    }
  });

  it("aceita substituição e mudança tática do usuário durante o jogo", () => {
    const m = new DetailedMatch(setups[0], setups[1], 7, { manual: { home: true } });
    for (let i = 0; i < 60; i++) m.advance();
    const t = m.team("home");
    const out = t.players.find((p) => p.onPitch && p.slot !== "GK")!;
    const inn = t.players.find((p) => !p.onPitch && !p.started && p.player.position !== "GK")!;
    expect(m.userSubstitute("home", out.player.id, inn.player.id)).toBeNull();
    m.userTactics("home", { ...t.tactics, mentality: 2 });
    const r = m.run();
    const homeSubs = r.events.filter((e) => e.type === "sub" && e.side === "home");
    // lado manual: só a substituição do usuário (e eventuais trocas forçadas por lesão)
    expect(homeSubs.some((e) => e.text.includes("opção do treinador"))).toBe(true);
    expect(homeSubs.every((e) => /treinador|lesão|expulsão/.test(e.text))).toBe(true);
    expect(r.home.players.find((p) => p.id === inn.player.id)).toBeDefined();
  });

  it("respeita relacionados, plano de jogo e funções", () => {
    const base = setups[0];
    const reserves = base.team.players.filter((p) => !base.lineup.includes(p.id) && p.position !== "GK");
    const only = reserves[0].id;
    const plan = { losingFrom: 1, losingMentality: 2 as const, drawingFrom: 1, drawingMentality: -2 as const };
    for (let s = 1; s <= 30; s++) {
      const r = simulateMatch({ ...base, tactics: { ...base.tactics, bench: [only], plan } }, setups[1], "detailed", s);
      const subs = r.home.players.filter((p) => !p.started);
      expect(subs.every((p) => p.id === only || p.position === "GK"), `seed ${s}`).toBe(true);
    }
    const r = simulateMatch({ ...base, tactics: { ...base.tactics, plan } }, setups[1], "detailed", 5);
    expect(r.events.some((e) => e.type === "tactic" && e.side === "home")).toBe(true);

    // pivô atrai mais cabeceios para o centroavante
    const stIdx = base.lineup.findIndex((id) => base.team.players.find((p) => p.id === id)?.position === "ST");
    const goalsBy = (roles: Record<number, "st-target" | "st-pace">) => {
      let shots = 0;
      for (let s = 1; s <= 60; s++) {
        const res = simulateMatch({ ...base, tactics: { ...base.tactics, roles } }, setups[1], "detailed", s);
        shots += res.home.players.find((p) => p.id === base.lineup[stIdx])?.shots ?? 0;
      }
      return shots;
    };
    if (stIdx >= 0) expect(goalsBy({ [stIdx]: "st-target" })).not.toBe(goalsBy({ [stIdx]: "st-pace" }));
  });

  it("condição física inicial reduz o rendimento", () => {
    const tired = Object.fromEntries(setups[0].team.players.map((p) => [p.id, 45]));
    let fresh = 0;
    let exhausted = 0;
    for (let s = 1; s <= 120; s++) {
      fresh += simulateMatch(setups[0], setups[1], "detailed", s).home.stats.xg;
      exhausted += simulateMatch(setups[0], setups[1], "detailed", s, { condition: tired }).home.stats.xg;
    }
    expect(exhausted).toBeLessThan(fresh);
  });
});

describe("competições", () => {
  it("campeonato rodada a rodada fecha a tabela", () => {
    const teams = setups.slice(0, 6).map((s) => s.team);
    const season = newSeason(teams, "statistical", 42, true);
    while (!seasonFinished(season)) {
      for (const f of season.rounds[season.current]) {
        const p = prepareFixture(season, setupMap, f);
        recordLeagueResult(season, setupMap, f, simulateMatch(p.home, p.away, "statistical", p.seed, p.options));
      }
    }
    for (const row of season.table) {
      expect(row.played).toBe(10);
      expect(row.points).toBe(row.wins * 3 + row.draws);
    }
    const gf = season.table.reduce((a, r) => a + r.goalsFor, 0);
    const ga = season.table.reduce((a, r) => a + r.goalsAgainst, 0);
    expect(gf).toBe(ga);
  });

  it("copa termina com um campeão", () => {
    const teams = setups.slice(0, 7).map((s) => s.team);
    const cup = newCup(teams, "statistical", 9);
    let guard = 0;
    while (!cupFinished(cup) && guard++ < 50) {
      const round = cup.rounds[cup.current];
      for (const t of round.ties) {
        if (t.winnerId) continue;
        const p = prepareFixture(cup, setupMap, { homeId: t.homeId!, awayId: t.awayId! }, { knockout: true });
        recordCupResult(cup, setupMap, t, simulateMatch(p.home, p.away, "statistical", p.seed, p.options));
        if (cup.rounds[cup.current] !== round) break;
      }
    }
    expect(cup.championId).toBeDefined();
    expect(cup.rounds.at(-1)?.name).toBe("Final");
  });

  it("carreira: compra, venda e virada de temporada", () => {
    const teams = setups.slice(0, 4).map((s) => s.team);
    const c = newCareer(teams, teams[0].id, "statistical", 5);
    c.budget = 1000;
    const before = c.teams[0].players.length;
    expect(buyPlayer(c, 0)).toBeNull();
    expect(c.teams[0].players.length).toBe(before + 1);
    const victim = c.teams[0].players.find((p) => p.position !== "GK")!;
    expect(sellPlayer(c, victim.id)).toBeNull();
    const age = c.teams[1].players[0].age ?? 0;
    endSeason(c);
    expect(c.season).toBe(2);
    expect(c.history).toHaveLength(1);
    const p = c.teams[1].players.find((x) => x.id === teams[1].players[0].id);
    if (p) expect(p.age).toBe(age + 1);
  });
});

describe("elencos históricos", () => {
  it("overalls condizentes", () => {
    const find = (team: string, name: string) => DEFAULT_TEAMS.find((t) => t.id === team)!.players.find((p) => p.name === name)!;
    expect(overall(find("real-madrid-2017", "Cristiano Ronaldo"))).toBeGreaterThanOrEqual(93);
    expect(overall(find("tottenham-2019", "Harry Kane"))).toBeGreaterThanOrEqual(88);
    expect(overall(find("santos-2011", "Neymar"))).toBeGreaterThanOrEqual(83);
  });
});

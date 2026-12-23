import { describe, expect, it } from "vitest";
import { WORLD, leagueClubs, serieAClubs } from "@seja/data";
import { advance, createWorldCareer, endSeason, simulateUserFixture } from "@seja/engine/world/career";
import { squadOf } from "@seja/engine/world/clubs";
import { overallAt, simulateMatch } from "@seja/engine";
import fc27 from "../raw/ea/fc27.json";

function playSeason(c: ReturnType<typeof createWorldCareer>) {
  for (let i = 0; i < 3000; i++) {
    const r = advance(WORLD, c);
    if (r.userFixture) simulateUserFixture(WORLD, c, r.userFixture, "statistical");
    else if (r.seasonOver) return true;
  }
  return false;
}

describe("mundo real", () => {
  it("tem os 20 clubes da Série A em 2026 e 2027 com elenco e escalação válidos", () => {
    for (const year of [2026, 2027]) {
      const clubs = serieAClubs(year);
      expect(clubs).toHaveLength(20);
      for (const id of clubs) {
        const t = WORLD.squads[id];
        expect(t, id).toBeDefined();
        expect(t.players.length).toBeGreaterThanOrEqual(18);
        expect(new Set(t.lineup).size).toBe(11);
        expect(t.lineup.every((pid) => t.players.some((p) => p.id === pid))).toBe(true);
        expect(WORLD.clubs[id].coach).toBeTruthy();
      }
    }
  });

  it("tem Premier League, LaLiga e Liga Portugal jogáveis", () => {
    const leagues = [
      ["premier-league", 20],
      ["laliga", 20],
      ["liga-portugal", 18],
    ] as const;
    for (const year of [2026, 2027]) {
      for (const [competitionId, clubCount] of leagues) {
        const clubs = leagueClubs(year, competitionId);
        expect(clubs, `${competitionId} ${year}`).toHaveLength(clubCount);
        for (const id of clubs) {
          const team = WORLD.squads[id];
          expect(team, id).toBeDefined();
          expect(team.players.length, id).toBeGreaterThanOrEqual(18);
          expect(new Set(team.lineup).size, id).toBe(11);
        }
      }
    }
  });

  it("mandante e visitante dividem a posse (táticas da pesquisa são válidas)", () => {
    const setup = (id: string) => ({ team: WORLD.squads[id], tactics: WORLD.squads[id].tactics, lineup: WORLD.squads[id].lineup });
    for (const id of serieAClubs(2026)) {
      const r = simulateMatch(setup(id), setup("flamengo"), "detailed", 3);
      expect(r.home.stats.passes, id).toBeGreaterThan(60);
      expect(r.away.stats.passes, id).toBeGreaterThan(60);
    }
  });

  it("mantém a referência do FC 26 para jogadores sem nota no FC 27", () => {
    const fla = WORLD.squads.flamengo.players.find((p) => p.name.includes("Arrascaeta"))!;
    expect(overallAt(fla)).toBe(83);
  });

  it("aplica as notas do FC 27 aos elencos brasileiros pesquisados", () => {
    const jeanLucas = WORLD.squads.bahia.players.find((p) => p.name === "Jean Lucas")!;
    expect(overallAt(jeanLucas)).toBe(76);
  });

  it("inicia novas carreiras com as transferências e notas do FC 27", () => {
    const career = createWorldCareer(WORLD, 2027, "laliga-fc-barcelona", 1);
    const rodri = career.squads["laliga-fc-barcelona"].players.find((p) => p.id.endsWith("-ea231866"))!;
    expect(overallAt(rodri)).toBe(90);
    expect(rodri.potential).toBe(91);
    expect(career.squads["premier-league-manchester-city"].players.some((p) => p.id.endsWith("-ea231866"))).toBe(false);
  });

  it("mantém os jogadores, overalls e potenciais de cada elenco do snapshot FC 27", () => {
    for (const [clubId, source] of Object.entries(fc27.squads)) {
      const team = WORLD.squads[clubId];
      const imported = new Map(team.players
        .filter((player) => player.id.startsWith(`${clubId}-ea`))
        .map((player) => [player.id, player]));
      expect(imported.size, clubId).toBe(source.players.length);
      for (const sourcePlayer of source.players) {
        const id = `${clubId}-ea${sourcePlayer.id}`;
        const player = imported.get(id);
        expect(player, id).toBeDefined();
        expect(player!.name, id).toBe(sourcePlayer.name);
        expect(overallAt(player!), id).toBe(sourcePlayer.ovr);
        expect(player!.potential, id).toBe(sourcePlayer.potential);
      }
    }
  });

  it("a idade avança no aniversário e os overalls mudam ao longo da temporada", () => {
    const c = createWorldCareer(WORLD, 2026, "flamengo", 4);
    const before = new Map(Object.values(c.squads).flatMap((t) => t.players.map((p) => [p.id, { age: p.age, ovr: overallAt(p), birth: p.birthDate }])));
    playSeason(c);
    const after = Object.values(c.squads).flatMap((t) => t.players);
    let aged = 0;
    let changed = 0;
    for (const p of after) {
      const b = before.get(p.id);
      if (!b) continue;
      if (b.birth && b.birth.slice(5) <= c.date.slice(5) && b.birth.slice(5) > "01-05") expect(p.age, p.name).toBe((b.age ?? 0) + 1);
      if (p.age !== b.age) aged++;
      if (overallAt(p) !== b.ovr) changed++;
    }
    expect(aged).toBeGreaterThan(500);
    expect(changed).toBeGreaterThan(300);
  });

  it("tem a Champions League com 36 clubes em 4 potes de 9, com elenco válido", () => {
    for (const year of [2026, 2027]) {
      const comp = WORLD.seasons[year].competitions.find((c) => c.id === "champions-league")!;
      expect(comp, `champions-league ${year}`).toBeDefined();
      const swiss = comp.phases[0];
      expect(swiss.type, `${year}`).toBe("swiss");
      if (swiss.type !== "swiss") return;
      expect(swiss.clubs).toHaveLength(36);
      expect(swiss.gamesPerClub).toBe(8);
      expect(swiss.advanceDirect).toBe(8);
      expect(swiss.playoffPool).toBe(16);
      for (const ref of swiss.clubs) {
        const id = ref as string;
        // a maioria tem elenco real (base EA); clubes sem elenco na EA caem no gerado (squadOf nunca falha)
        const t = squadOf(WORLD, null, id);
        expect(t.players.length, id).toBeGreaterThanOrEqual(18);
        expect(new Set(t.lineup).size, id).toBe(11);
      }
    }
  });

  it.each([2026, 2027])("joga uma temporada completa começando em %i", (year) => {
    const c = createWorldCareer(WORLD, year, "palmeiras", 1);
    expect(playSeason(c)).toBe(true);
    for (const comp of c.comps) expect(comp.champion, comp.id).toBeTruthy();
    const league = c.comps.find((x) => x.id === "brasileirao-a")!;
    expect(league.phases[0].table!.every((r) => r.p === 38)).toBe(true);
    endSeason(WORLD, c, WORLD.seasons[year]);
    expect(c.year).toBe(year + 1);
    expect(c.comps.find((x) => x.id === "libertadores")).toBeDefined();
  });
});

import { describe, expect, it } from "vitest";
import { createRng } from "@seja/engine/rng";
import { assignRounds, swissPairing } from "@seja/engine/world/swiss";

const GAMES_PER_CLUB = 8;
const POT_COUNT = GAMES_PER_CLUB / 2;
const POT_SIZE = 9;
const CLUBS = Array.from({ length: POT_COUNT * POT_SIZE }, (_, i) => `club-${i}`);

// como na Champions real: a maioria dos países tem 1 clube só (sem restrição nenhuma);
// um punhado tem 2 (ali dá pra evitar o confronto quase sempre). Diferente de uma divisão
// 50/50, que seria combinatoriamente impossível de zerar dentro dos potes.
const PAIRED_COUNTRIES = [
  ["club-0", "club-9"],
  ["club-1", "club-18"],
  ["club-2", "club-27"],
  ["club-10", "club-19"],
];
const countryMap = new Map<string, string>();
PAIRED_COUNTRIES.forEach(([a, b], i) => {
  countryMap.set(a, `PAR${i}`);
  countryMap.set(b, `PAR${i}`);
});
const countryOf = (id: string) => countryMap.get(id) ?? `SOLO-${id}`;

describe("swissPairing", () => {
  it("dá a cada clube exatamente gamesPerClub jogos, sem repetir rival nem jogar contra si mesmo", () => {
    const rng = createRng(1);
    const games = swissPairing(CLUBS, GAMES_PER_CLUB, countryOf, rng);
    expect(games).toHaveLength((CLUBS.length * GAMES_PER_CLUB) / 2);

    const perClub = new Map<string, { opponents: Set<string>; home: number; away: number }>();
    for (const id of CLUBS) perClub.set(id, { opponents: new Set(), home: 0, away: 0 });
    for (const [h, a] of games) {
      expect(h).not.toBe(a);
      const home = perClub.get(h)!;
      const away = perClub.get(a)!;
      expect(home.opponents.has(a)).toBe(false);
      expect(away.opponents.has(h)).toBe(false);
      home.opponents.add(a);
      away.opponents.add(h);
      home.home++;
      away.away++;
    }
    for (const [id, s] of perClub) {
      expect(s.opponents.size, id).toBe(GAMES_PER_CLUB);
      expect(s.home, id).toBe(GAMES_PER_CLUB / 2);
      expect(s.away, id).toBe(GAMES_PER_CLUB / 2);
    }
  });

  it("evita confronto do mesmo país quando é viável (poucos países com 2 clubes)", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const games = swissPairing(CLUBS, GAMES_PER_CLUB, countryOf, createRng(seed));
      const sameCountry = games.filter(([h, a]) => countryOf(h) === countryOf(a));
      expect(sameCountry, `seed ${seed}`).toHaveLength(0);
    }
  });

  it("é determinístico pela seed", () => {
    const games1 = swissPairing(CLUBS, GAMES_PER_CLUB, countryOf, createRng(42));
    const games2 = swissPairing(CLUBS, GAMES_PER_CLUB, countryOf, createRng(42));
    expect(games1).toEqual(games2);
  });

  it("sem restrição de país (countryOf sempre undefined), continua regular", () => {
    const rng = createRng(3);
    const games = swissPairing(CLUBS, GAMES_PER_CLUB, () => undefined, rng);
    expect(games).toHaveLength((CLUBS.length * GAMES_PER_CLUB) / 2);
  });
});

describe("assignRounds", () => {
  it("nunca repete um clube na mesma rodada", () => {
    const rng = createRng(5);
    const games = swissPairing(CLUBS, GAMES_PER_CLUB, countryOf, rng);
    const round = assignRounds(games, rng);
    const byRound = new Map<number, Set<string>>();
    games.forEach(([h, a], i) => {
      const r = round[i];
      const seen = byRound.get(r) ?? new Set<string>();
      expect(seen.has(h), `${h} repetido na rodada ${r}`).toBe(false);
      expect(seen.has(a), `${a} repetido na rodada ${r}`).toBe(false);
      seen.add(h);
      seen.add(a);
      byRound.set(r, seen);
    });
  });
});

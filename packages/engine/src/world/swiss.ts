import type { Rng } from "../rng";

export type SwissGame = [home: string, away: string];

function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Jogos de um clube contra os outros do próprio pote: um único ciclo cobre o pote com grau 2 (1 casa, 1 fora). */
function ownPotGames(pot: string[]): SwissGame[] {
  return pot.map((club, i) => [club, pot[(i + 1) % pot.length]] as SwissGame);
}

/**
 * Jogos entre dois potes: cada clube joga 2 do outro pote (1 casa, 1 fora), via dois
 * deslocamentos (identidade e `+k`, k ≠ 0), que nunca colidem no mesmo rival.
 */
function crossPotGames(potA: string[], potB: string[], k: number): SwissGame[] {
  const n = potA.length;
  const games: SwissGame[] = [];
  for (let i = 0; i < n; i++) games.push([potA[i], potB[i]]);
  for (let i = 0; i < n; i++) games.push([potB[i], potA[(i + k) % n]]);
  return games;
}

function buildGames(pots: string[][], offsets: number[][]): SwissGame[] {
  const games: SwissGame[] = [];
  for (const pot of pots) games.push(...ownPotGames(pot));
  for (let i = 0; i < pots.length; i++) for (let j = i + 1; j < pots.length; j++) games.push(...crossPotGames(pots[i], pots[j], offsets[i][j]));
  return games;
}

function countSameCountry(games: SwissGame[], countryOf: (id: string) => string | undefined): number {
  return games.filter(([h, a]) => countryOf(h) === countryOf(a)).length;
}

/**
 * Sorteia a fase de liga única por potes de força (Champions League, formato 2024/25+):
 * `clubs` já vem ordenado por força (melhores primeiro); divide em `gamesPerClub / 2`
 * potes de tamanho igual e dá a cada clube 2 jogos (1 casa, 1 fora) contra cada pote,
 * incluindo o próprio.
 *
 * Tenta, por busca local (troca a posição de dois clubes dentro de um pote e mede se
 * piora), evitar confronto entre clubes do mesmo país — melhor esforço: não é o
 * sorteio real da UEFA, e não garante zero confrontos do mesmo país.
 */
export function swissPairing(clubs: string[], gamesPerClub: number, countryOf: (id: string) => string | undefined, rng: Rng): SwissGame[] {
  const potCount = gamesPerClub / 2;
  const potSize = clubs.length / potCount;
  const pots = Array.from({ length: potCount }, (_, i) => shuffle(clubs.slice(i * potSize, (i + 1) * potSize), rng));
  const offsets: number[][] = pots.map(() => []);
  for (let i = 0; i < potCount; i++) for (let j = i + 1; j < potCount; j++) offsets[i][j] = 1 + Math.floor(rng() * (potSize - 1));

  let games = buildGames(pots, offsets);
  let best = countSameCountry(games, countryOf);
  for (let attempt = 0; attempt < 400 && best > 0; attempt++) {
    const pot = pots[Math.floor(rng() * pots.length)];
    const a = Math.floor(rng() * pot.length);
    const b = Math.floor(rng() * pot.length);
    if (a === b) continue;
    [pot[a], pot[b]] = [pot[b], pot[a]];
    const candidate = buildGames(pots, offsets);
    const count = countSameCountry(candidate, countryOf);
    if (count <= best) {
      games = candidate;
      best = count;
    } else {
      [pot[a], pot[b]] = [pot[b], pot[a]]; // não melhorou: desfaz
    }
  }
  return games;
}

/**
 * Agrupa os jogos em rodadas (coloração gulosa): cada rodada não repete clube.
 * Serve só para espalhar as datas iniciais; `scheduleWithRest` corrige qualquer sobra.
 */
export function assignRounds(games: SwissGame[], rng: Rng): number[] {
  const order = shuffle(games.map((_, i) => i), rng);
  const lastRound = new Map<string, Set<number>>();
  const round = new Array<number>(games.length);
  for (const i of order) {
    const [h, a] = games[i];
    const used = new Set([...(lastRound.get(h) ?? []), ...(lastRound.get(a) ?? [])]);
    let r = 0;
    while (used.has(r)) r++;
    round[i] = r;
    for (const club of [h, a]) (lastRound.get(club) ?? lastRound.set(club, new Set()).get(club)!).add(r);
  }
  return round;
}

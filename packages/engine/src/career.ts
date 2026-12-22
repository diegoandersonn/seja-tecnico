import { createRng, randInt, type Rng } from "./rng";
import { autoLineup, isValidLineup, overall, LINE_OF } from "./ratings";
import { newSeason, seasonRng, type SeasonState } from "./season";
import type { Attributes, Player, Position, SimulationMode, TeamData } from "./types";

export interface MarketPlayer {
  player: Player;
  fromTeamId: string | null;
  price: number;
}

export interface CareerHistory {
  season: number;
  position: number;
  champion: string;
  topScorer: string;
}

export interface CareerState {
  version: 1;
  teamId: string;
  season: number;
  /** em milhões */
  budget: number;
  teams: TeamData[];
  league: SeasonState;
  history: CareerHistory[];
  market: MarketPlayer[];
  news: string[];
  seed: number;
  rngCalls: number;
}

const FIRST = ["Lucas", "Gabriel", "Matheus", "Rafael", "Pedro", "Thiago", "Bruno", "Felipe", "Gustavo", "Caio", "Vinícius", "Igor", "Danilo", "Renan", "Wesley", "Kauã", "Arthur", "Davi", "Enzo", "Miguel", "Luan", "Yuri", "João", "Samuel"];
const LAST = ["Silva", "Souza", "Oliveira", "Santos", "Pereira", "Costa", "Almeida", "Lima", "Araújo", "Ribeiro", "Carvalho", "Gomes", "Martins", "Rocha", "Barbosa", "Moura", "Mendes", "Dias", "Nunes", "Vieira", "Ramos", "Freitas"];

const TEMPLATE: Record<Position, number[]> = {
  GK: [45, 20, 50, 30, 25, 60, 70],
  CB: [60, 35, 55, 48, 72, 72, 10],
  LB: [72, 42, 62, 62, 66, 64, 10],
  RB: [72, 42, 62, 62, 66, 64, 10],
  CDM: [60, 50, 66, 60, 70, 70, 10],
  CM: [64, 58, 72, 68, 58, 64, 10],
  CAM: [68, 66, 72, 72, 40, 58, 10],
  LM: [76, 60, 68, 72, 42, 60, 10],
  RM: [76, 60, 68, 72, 42, 60, 10],
  LW: [80, 66, 64, 74, 35, 60, 10],
  RW: [80, 66, 64, 74, 35, 60, 10],
  ST: [72, 72, 58, 66, 32, 70, 10],
};
const KEYS: (keyof Attributes)[] = ["pace", "shooting", "passing", "dribbling", "defending", "physical", "goalkeeping"];
const cap = (v: number) => Math.max(15, Math.min(97, Math.round(v)));

/** Valor de mercado em milhões, pelo overall e pela idade. */
export function playerValue(p: Player): number {
  const ovr = overall(p);
  const age = p.age ?? 26;
  const ageMult = age <= 21 ? 1.6 : age <= 24 ? 1.35 : age <= 28 ? 1 : age <= 31 ? 0.7 : 0.4;
  return Math.max(0.2, Math.round(Math.max(0, (ovr - 50) / 10) ** 3 * 1.5 * ageMult * 10) / 10);
}

export function youthPlayer(teamId: string, position: Position, rng: Rng, quality = 0): Player {
  const name = `${FIRST[Math.floor(rng() * FIRST.length)]} ${LAST[Math.floor(rng() * LAST.length)]}`;
  const attributes = {} as Attributes;
  TEMPLATE[position].forEach((base, i) => {
    const k = KEYS[i];
    attributes[k] = position !== "GK" && k === "goalkeeping" ? base : cap(base - 6 + quality + (rng() - 0.5) * 12);
  });
  attributes.stamina = cap(62 + rng() * 25);
  return { id: `${teamId}-y${Math.floor(rng() * 1e9)}`, name, number: randInt(rng, 30, 99), position, age: randInt(rng, 17, 20), attributes };
}

/** Evolução anual: jovens crescem, veteranos declinam (velocidade e fôlego primeiro). */
export function evolve(p: Player, rng: Rng): Player {
  const age = (p.age ?? 25) + 1;
  const a = { ...p.attributes };
  const trend = age <= 21 ? 3 : age <= 24 ? 1.8 : age <= 28 ? 0.4 : age <= 31 ? -0.8 : age <= 33 ? -2 : -3.5;
  for (const k of KEYS) {
    if (p.position !== "GK" && k === "goalkeeping") continue;
    if (p.position === "GK" && k !== "goalkeeping" && k !== "passing") continue;
    const physicalPenalty = (k === "pace" || k === "physical") && trend < 0 ? 1.4 : 1;
    a[k] = cap(a[k]! + trend * physicalPenalty + (rng() - 0.5) * 3);
  }
  a.stamina = cap(a.stamina + (trend < 0 ? trend * 1.2 : trend * 0.5) + (rng() - 0.5) * 2);
  return { ...p, age, attributes: a };
}

function ensureLineup(team: TeamData): TeamData {
  if (isValidLineup(team, team.tactics, team.lineup)) return team;
  return { ...team, lineup: autoLineup(team, team.tactics.formation) };
}

function buildMarket(state: CareerState, rng: Rng): MarketPlayer[] {
  const out: MarketPlayer[] = [];
  for (const t of state.teams) {
    if (t.id === state.teamId) continue;
    const listed = [...t.players].sort(() => rng() - 0.5).slice(0, 4);
    for (const p of listed) out.push({ player: p, fromTeamId: t.id, price: Math.round(playerValue(p) * 1.25 * 10) / 10 });
  }
  const positions: Position[] = ["GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LW", "RW", "ST"];
  for (let i = 0; i < 8; i++) {
    const p = youthPlayer("livre", positions[Math.floor(rng() * positions.length)], rng, 8 + rng() * 6);
    p.age = randInt(rng, 19, 31);
    out.push({ player: p, fromTeamId: null, price: Math.round(playerValue(p) * 0.6 * 10) / 10 });
  }
  return out.sort((a, b) => overall(b.player) - overall(a.player));
}

export function newCareer(teams: TeamData[], teamId: string, mode: SimulationMode, seed: number): CareerState {
  const sorted = [...teams].sort((a, b) => avgOverall(b) - avgOverall(a));
  const rank = sorted.findIndex((t) => t.id === teamId);
  const state: CareerState = {
    version: 1,
    teamId,
    season: 1,
    budget: Math.round(15 + (teams.length - rank) * 6),
    teams: teams.map(ensureLineup),
    league: newSeason(teams, mode, seed),
    history: [],
    market: [],
    news: [`Bem-vindo ao comando do ${teams.find((t) => t.id === teamId)?.name}!`],
    seed,
    rngCalls: 0,
  };
  state.market = buildMarket(state, seasonRng(state));
  return state;
}

export function avgOverall(t: TeamData) {
  const top = t.players.map(overall).sort((a, b) => b - a).slice(0, 11);
  return top.reduce((a, b) => a + b, 0) / (top.length || 1);
}

export function buyPlayer(state: CareerState, idx: number): string | null {
  const item = state.market[idx];
  if (!item) return "Jogador não encontrado";
  const mine = state.teams.find((t) => t.id === state.teamId)!;
  if (item.price > state.budget) return "Orçamento insuficiente";
  if (mine.players.length >= 26) return "Elenco cheio (máximo 26)";
  const rng = seasonRng(state);
  state.budget = Math.round((state.budget - item.price) * 10) / 10;
  if (item.fromTeamId) {
    state.teams = state.teams.map((t) => {
      if (t.id !== item.fromTeamId) return t;
      let players = t.players.filter((p) => p.id !== item.player.id);
      if (players.length < 18) players = [...players, youthPlayer(t.id, item.player.position, rng, 4)];
      return ensureLineup({ ...t, players });
    });
  }
  const used = new Set(mine.players.map((p) => p.number));
  let number = item.player.number;
  while (used.has(number)) number++;
  state.teams = state.teams.map((t) => (t.id === state.teamId ? { ...t, players: [...t.players, { ...item.player, number }] } : t));
  state.market.splice(idx, 1);
  state.news.unshift(`Contratado: ${item.player.name} por ${item.price} mi.`);
  return null;
}

export function sellPlayer(state: CareerState, playerId: string): string | null {
  const mine = state.teams.find((t) => t.id === state.teamId)!;
  const p = mine.players.find((x) => x.id === playerId);
  if (!p) return "Jogador não encontrado";
  if (mine.players.length <= 16) return "Elenco mínimo de 16 jogadores";
  if (p.position === "GK" && mine.players.filter((x) => x.position === "GK").length <= 1) return "Você precisa de um goleiro";
  const rng = seasonRng(state);
  const buyers = state.teams.filter((t) => t.id !== state.teamId);
  const buyer = buyers[Math.floor(rng() * buyers.length)];
  const price = Math.round(playerValue(p) * 0.9 * 10) / 10;
  state.budget = Math.round((state.budget + price) * 10) / 10;
  state.teams = state.teams.map((t) => {
    if (t.id === state.teamId) return ensureLineup({ ...t, players: t.players.filter((x) => x.id !== playerId), lineup: t.lineup.filter((id) => id !== playerId) });
    if (t.id === buyer.id) return { ...t, players: [...t.players, p] };
    return t;
  });
  state.news.unshift(`${p.name} vendido ao ${buyer.name} por ${price} mi.`);
  return null;
}

/** Fecha a temporada: premiação, evolução dos jogadores, aposentadorias e novo campeonato. */
export function endSeason(state: CareerState) {
  const rng = seasonRng(state);
  const table = state.league.table;
  const pos = table.findIndex((r) => r.teamId === state.teamId) + 1;
  const prize = (table.length - pos + 1) * 4 + (pos === 1 ? 10 : 0);
  const top = [...state.league.players].sort((a, b) => b.goals - a.goals)[0];
  state.history.unshift({ season: state.season, position: pos, champion: table[0]?.name ?? "", topScorer: top ? `${top.name} (${top.goals})` : "" });
  state.budget = Math.round((state.budget + prize) * 10) / 10;
  state.news.unshift(`Temporada ${state.season} encerrada: ${pos}º lugar, prêmio de ${prize} mi.`);

  state.teams = state.teams.map((t) => {
    const players: Player[] = [];
    for (const p of t.players) {
      const evolved = evolve(p, rng);
      if ((evolved.age ?? 0) >= 35 && rng() < 0.5 + ((evolved.age ?? 0) - 35) * 0.2) {
        if (t.id === state.teamId) state.news.unshift(`${p.name} se aposentou aos ${evolved.age}.`);
        players.push(youthPlayer(t.id, p.position, rng, LINE_OF[p.position] === "GK" ? 0 : 3));
      } else players.push(evolved);
    }
    return ensureLineup({ ...t, players, lineup: t.lineup.filter((id) => players.some((p) => p.id === id)) });
  });

  state.season++;
  state.league = newSeason(state.teams, state.league.mode, Math.floor(rng() * 2 ** 31));
  state.market = buildMarket(state, rng);
}

export { createRng };

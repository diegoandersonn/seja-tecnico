import { clamp } from "./rng";
import { attrValue } from "./attributes";
import { FORMATIONS, LINE_OF, familiarity, overallAt } from "./ratings";
import type {
  AttributeKey,
  MatchSetup,
  Player,
  PlayerMatchReport,
  Position,
  Side,
  Tactics,
  TeamData,
  TeamMatchReport,
  TeamStats,
  TeamStrength,
} from "./types";

export interface PlayerState {
  player: Player;
  slot: Position;
  /** índice da vaga na formação (-1 no banco) — usado pelas funções táticas */
  slotIndex: number;
  energy: number;
  onPitch: boolean;
  started: boolean;
  minuteIn: number;
  minuteOut: number | null;
  sentOff: boolean;
  injured: boolean;
  yellow: number;
  rating: number;
  goals: number;
  assists: number;
  shots: number;
  shotsOnTarget: number;
  xg: number;
  passes: number;
  passesCompleted: number;
  keyPasses: number;
  tackles: number;
  interceptions: number;
  dribbles: number;
  saves: number;
  fouls: number;
}

export interface TeamState {
  side: Side;
  team: TeamData;
  tactics: Tactics;
  initialMentality: number;
  players: PlayerState[];
  subsUsed: number;
  stats: TeamStats;
  possessionTicks: number;
  /** Embalo: -1 (abalado) a 1 (embalado). */
  momentum: number;
  penalties: number;
}

export const MAX_SUBS = 5;

export function emptyStats(): TeamStats {
  return {
    goals: 0,
    xg: 0,
    shots: 0,
    shotsOnTarget: 0,
    shotsBlocked: 0,
    bigChances: 0,
    possession: 50,
    passes: 0,
    passesCompleted: 0,
    corners: 0,
    fouls: 0,
    yellowCards: 0,
    redCards: 0,
    offsides: 0,
    tackles: 0,
    interceptions: 0,
    saves: 0,
    dribbles: 0,
  };
}

function newPlayerState(player: Player, slot: Position, started: boolean, slotIndex = -1): PlayerState {
  return {
    player,
    slot,
    slotIndex,
    energy: 100,
    onPitch: started,
    started,
    minuteIn: started ? 0 : -1,
    minuteOut: null,
    sentOff: false,
    injured: false,
    yellow: 0,
    rating: 6.0,
    goals: 0,
    assists: 0,
    shots: 0,
    shotsOnTarget: 0,
    xg: 0,
    passes: 0,
    passesCompleted: 0,
    keyPasses: 0,
    tackles: 0,
    interceptions: 0,
    dribbles: 0,
    saves: 0,
    fouls: 0,
  };
}

export function createTeamState(side: Side, setup: MatchSetup, condition?: Record<string, number>): TeamState {
  const slots = FORMATIONS[setup.tactics.formation];
  const byId = new Map(setup.team.players.map((p) => [p.id, p]));
  const players: PlayerState[] = setup.lineup.map((id, i) => newPlayerState(byId.get(id)!, slots[i], true, i));
  if (condition) for (const p of players) p.energy = condition[p.player.id] ?? 100;
  const starters = new Set(setup.lineup);
  for (const p of setup.team.players) {
    if (!starters.has(p.id)) {
      const ps = newPlayerState(p, p.position, false);
      if (condition) ps.energy = condition[p.id] ?? 100;
      players.push(ps);
    }
  }
  return {
    side,
    team: setup.team,
    tactics: { ...setup.tactics },
    initialMentality: setup.tactics.mentality,
    players,
    subsUsed: 0,
    stats: emptyStats(),
    possessionTicks: 0,
    momentum: 0,
    penalties: 0,
  };
}

export const onPitch = (t: TeamState) => t.players.filter((p) => p.onPitch);
export const bench = (t: TeamState) => t.players.filter((p) => !p.onPitch && !p.started && p.minuteIn < 0);

/** Reservas que podem entrar: os relacionados (na ordem definida) ou, sem lista, todo o banco. */
export function subOptions(t: TeamState): PlayerState[] {
  const all = bench(t);
  const list = t.tactics.bench;
  if (!list?.length) return all;
  // com lista definida, só os relacionados podem entrar (mesmo que já tenham sido usados todos)
  return list.map((id) => all.find((p) => p.player.id === id)).filter((p): p is PlayerState => !!p);
}

/** Fator de condição física: a partir de ~65% de energia o rendimento cai mais rápido. */
export function energyFactor(energy: number): number {
  if (energy >= 65) return 1 - (100 - energy) * 0.0015;
  return clamp(0.9475 - (65 - energy) * 0.006, 0.6, 1);
}

/** Veteranos perdem energia mais rápido; stamina continua sendo o fator predominante. */
export function ageFatigueFactor(age?: number): number {
  if (!age || age <= 28) return 1;
  if (age <= 32) return 1 + (age - 28) * 0.015;
  if (age <= 36) return 1.06 + (age - 32) * 0.025;
  return 1.16 + (age - 36) * 0.035;
}

/** Carga de corrida aproximada por posição e função tática. */
export function runningLoad(p: PlayerState, tactics: Tactics): number {
  const byPosition: Record<Position, number> = {
    GK: 0.3,
    CB: 0.88,
    LB: 1.08,
    RB: 1.08,
    CDM: 0.98,
    CM: 1.1,
    CAM: 1.08,
    LM: 1.14,
    RM: 1.14,
    LW: 1.1,
    RW: 1.1,
    ST: 0.94,
  };
  const byRole: Partial<Record<NonNullable<Tactics["roles"]>[number], number>> = {
    "fullback-attack": 1.12,
    "fullback-defend": 0.9,
    "winger-wide": 1.1,
    "winger-inside": 1.07,
    "dm-destroyer": 1.08,
    "dm-builder": 0.98,
    "cm-playmaker": 1.05,
    "cm-runner": 1.12,
    "st-target": 0.92,
    "st-pace": 1.08,
    "cb-stopper": 1.05,
    "cb-builder": 0.96,
  };
  const role = p.slotIndex >= 0 ? tactics.roles?.[p.slotIndex] : undefined;
  return byPosition[p.slot] * (role ? byRole[role] ?? 1 : 1);
}

/** Desgaste por minuto para o motor lance a lance e a aproximação estatística. */
export function fatiguePerMinute(p: PlayerState, tactics: Tactics, weather: "clear" | "rain" | "heat" | "cold" = "clear", heavyPitch = false): number {
  const tactical =
    (1 + (tactics.tempo - 3) * 0.08 + (tactics.pressing - 3) * 0.1 + (tactics.style === "gegenpress" ? 0.1 : 0)) *
    (weather === "heat" ? 1.25 : weather === "cold" ? 0.95 : 1) *
    (heavyPitch ? 1.1 : 1);
  return 0.58 * (1.5 - p.player.attributes.stamina / 100) * tactical * ageFatigueFactor(p.player.age) * runningLoad(p, tactics);
}

/** Atributo efetivo: considera posição improvisada e cansaço. */
export function eff(p: PlayerState, attr: AttributeKey): number {
  const fam = attr === "goalkeeping" ? 1 : 0.5 + 0.5 * familiarity(p.player.position, p.slot);
  return attrValue(p.player, attr) * fam * energyFactor(p.energy);
}

const nominalCount = (t: TeamState, line: string) =>
  FORMATIONS[t.tactics.formation].filter((pos) => LINE_OF[pos] === line).length || 1;

/**
 * Força por setor, dividida pelo número nominal de jogadores do setor:
 * uma expulsão reduz naturalmente a força da linha afetada.
 */
export function computeStrength(t: TeamState): TeamStrength {
  const ps = onPitch(t);
  const line = (l: string) => ps.filter((p) => LINE_OF[p.slot] === l);
  const gk = line("GK")[0];
  const defs = line("DEF");
  const mids = line("MID");
  const atts = line("ATT");
  const holding = mids.filter((p) => p.slot === "CDM");
  const creative = mids.filter((p) => p.slot === "CAM" || p.slot === "LM" || p.slot === "RM");

  const defVal = (p: PlayerState) => eff(p, "defending") * 0.55 + eff(p, "physical") * 0.25 + eff(p, "pace") * 0.2;
  const midVal = (p: PlayerState) =>
    eff(p, "passing") * 0.4 + eff(p, "dribbling") * 0.2 + eff(p, "physical") * 0.2 + eff(p, "defending") * 0.2;
  const attVal = (p: PlayerState) => eff(p, "shooting") * 0.4 + eff(p, "dribbling") * 0.3 + eff(p, "pace") * 0.3;

  const sum = (arr: PlayerState[], f: (p: PlayerState) => number) => arr.reduce((a, p) => a + f(p), 0);

  const defense =
    (sum(defs, defVal) + sum(holding, defVal) * 0.5) / (nominalCount(t, "DEF") + holding.length * 0.5 || 1);
  const midfield = sum(mids, midVal) / nominalCount(t, "MID");
  const attack =
    (sum(atts, attVal) + sum(creative, attVal) * 0.5) / (nominalCount(t, "ATT") + creative.length * 0.5 || 1);
  const goalkeeping = gk ? eff(gk, "goalkeeping") : 20;

  const all = ps.reduce((a, p) => a + overallAt(p.player, p.slot), 0) / 11;
  return {
    overall: Math.round(all),
    goalkeeping: Math.round(goalkeeping),
    defense: Math.round(defense),
    midfield: Math.round(midfield),
    attack: Math.round(attack),
  };
}

export function buildReport(t: TeamState, initialStrength: TeamStrength): TeamMatchReport {
  const played = t.players.filter((p) => p.started || p.minuteIn >= 0);
  const players: PlayerMatchReport[] = played.map((p) => ({
    id: p.player.id,
    name: p.player.name,
    number: p.player.number,
    position: p.slot,
    naturalPosition: p.player.position,
    overall: overallAt(p.player, p.slot),
    pace: p.player.attributes.pace,
    started: p.started,
    minuteIn: p.minuteIn,
    minuteOut: p.minuteOut,
    energy: Math.round(p.energy),
    rating: Math.round(clamp(p.rating, 3, 10) * 10) / 10,
    goals: p.goals,
    assists: p.assists,
    shots: p.shots,
    shotsOnTarget: p.shotsOnTarget,
    xg: Math.round(p.xg * 100) / 100,
    passes: p.passes,
    passesCompleted: p.passesCompleted,
    keyPasses: p.keyPasses,
    tackles: p.tackles,
    interceptions: p.interceptions,
    dribbles: p.dribbles,
    saves: p.saves,
    fouls: p.fouls,
    yellow: p.yellow,
    red: p.sentOff,
    injured: p.injured,
  }));
  return {
    teamId: t.team.id,
    name: t.team.name,
    shortName: t.team.shortName,
    colors: t.team.colors,
    tactics: t.tactics,
    strength: initialStrength,
    stats: { ...t.stats, xg: Math.round(t.stats.xg * 100) / 100 },
    players,
  };
}

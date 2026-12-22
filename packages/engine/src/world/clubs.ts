import { createRng } from "../rng";
import { autoLineup } from "../ratings";
import type { Attributes, Player, Position, Tactics, TeamData } from "../types";
import type { ClubMeta, SeasonDef, WorldCareer } from "./types";

/** Dados fixos do mundo: clubes, elencos reais e temporadas com dados reais. */
export interface WorldData {
  clubs: Record<string, ClubMeta>;
  squads: Record<string, TeamData>;
  seasons: Record<number, SeasonDef>;
}

const FIRST_BR = ["Lucas", "Gabriel", "Matheus", "Rafael", "Pedro", "Thiago", "Bruno", "Felipe", "Gustavo", "Caio", "Vinícius", "Igor", "Danilo", "Renan", "Wesley", "Kauã", "Arthur", "Davi", "Enzo", "Luan", "Yuri", "João", "Samuel", "Diego", "Everton", "Marcos", "Henrique", "Murilo", "Ruan", "Alef"];
const LAST_BR = ["Silva", "Souza", "Oliveira", "Santos", "Pereira", "Costa", "Almeida", "Lima", "Araújo", "Ribeiro", "Carvalho", "Gomes", "Martins", "Rocha", "Barbosa", "Moura", "Mendes", "Dias", "Nunes", "Vieira", "Ramos", "Freitas", "Teixeira", "Cardoso"];
const FIRST_ES = ["Juan", "Matías", "Santiago", "Nicolás", "Facundo", "Diego", "Luis", "Carlos", "Andrés", "Sebastián", "Franco", "Agustín", "José", "Miguel", "Tomás", "Rodrigo", "Emiliano", "Gonzalo"];
const LAST_ES = ["González", "Rodríguez", "Gómez", "Fernández", "López", "Díaz", "Martínez", "Pérez", "Sánchez", "Romero", "Torres", "Ramírez", "Flores", "Acosta", "Benítez", "Medina", "Herrera", "Suárez"];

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
const SQUAD: Position[] = ["GK", "GK", "RB", "CB", "CB", "CB", "LB", "CDM", "CDM", "CM", "CM", "CAM", "RM", "LM", "RW", "LW", "ST", "ST"];
const DEFAULT_TACTICS: Tactics = { formation: "4-4-2", mentality: 0, pressing: 3, tempo: 3, width: "normal", passingStyle: "mixed", defensiveLine: "medium" };

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const DEFAULT_STRENGTH: Record<string, number> = { A: 70, B: 64, C: 59, D: 55, state: 52, foreign: 66 };
const SPANISH = new Set(["ARG", "URU", "PAR", "CHI", "COL", "PER", "ECU", "BOL", "VEN", "MEX"]);

/** Elenco gerado (determinístico pelo id) para clubes sem elenco real. */
export function generateSquad(meta: ClubMeta): TeamData {
  const rng = createRng(hash(meta.id));
  const strength = meta.strength ?? DEFAULT_STRENGTH[meta.tier] ?? 60;
  const es = SPANISH.has(meta.country);
  const first = es ? FIRST_ES : FIRST_BR;
  const last = es ? LAST_ES : LAST_BR;
  const used = new Set<string>();
  const players: Player[] = SQUAD.map((position, i) => {
    let name = "";
    do name = `${first[Math.floor(rng() * first.length)]} ${last[Math.floor(rng() * last.length)]}`;
    while (used.has(name));
    used.add(name);
    const reserve = SQUAD.indexOf(position) !== i;
    const q = strength - 66 + (reserve ? -4 : 0) + (rng() - 0.5) * 6;
    const attributes = {} as Attributes;
    TEMPLATE[position].forEach((base, k) => {
      const key = KEYS[k];
      attributes[key] = position !== "GK" && key === "goalkeeping" ? base : Math.max(20, Math.min(95, Math.round(base + q + (rng() - 0.5) * 10)));
    });
    attributes.stamina = Math.round(60 + rng() * 25);
    return { id: `${meta.id}-g${i + 1}`, name, number: i === 0 ? 1 : i + 1, position, age: 19 + Math.floor(rng() * 15), attributes };
  });
  const team: TeamData = { id: meta.id, name: meta.name, shortName: meta.shortName, colors: meta.colors, tactics: DEFAULT_TACTICS, lineup: [], players };
  team.lineup = autoLineup(team, team.tactics.formation);
  return team;
}

const cache = new Map<string, TeamData>();

/** Elenco atual de um clube: o alterado na carreira, o real ou um gerado. */
export function squadOf(world: WorldData, c: WorldCareer | null, id: string): TeamData {
  const own = c?.squads[id];
  if (own) return own;
  const real = world.squads[id];
  if (real) return real;
  let gen = cache.get(id);
  if (!gen) {
    const meta = world.clubs[id] ?? { id, name: id, shortName: id.slice(0, 3).toUpperCase(), country: "BRA", tier: "state", colors: { primary: "#475569", secondary: "#f8fafc" } };
    gen = generateSquad(meta);
    cache.set(id, gen);
  }
  return gen;
}

export function clubName(world: WorldData, id: string) {
  return world.clubs[id]?.name ?? id;
}

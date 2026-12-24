// Monta dist/world.json a partir dos elencos pesquisados e das bases do EA SPORTS FC em raw/.
// Uso: npm run build-world
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { FORMATIONS, autoLineup, overallAt } from "@seja/engine/ratings";
import type { Attributes, Player, Position, Tactics, TeamData } from "@seja/engine/types";
import type { ClubMeta, CompDef, EntrantRef, PhaseDef, SeasonDef } from "@seja/engine/world/types";
import { generateSquad } from "@seja/engine/world/clubs";

// ---------- utilidades ----------

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const clampAttr = (v: number) => Math.max(10, Math.min(99, Math.round(v)));

const REF_DATE = "2026-12-21";
/** Data de nascimento estimada (sem fonte): dia do ano pelo hash do id, coerente com a idade em 21/12/2026. */
function fallbackBirth(id: string, age: number) {
  const doy = hash(`${id}-nasc`) % 365;
  const d = new Date(Date.UTC(2001, 0, 1 + doy));
  const mmdd = d.toISOString().slice(5, 10);
  const year = 2026 - age - (mmdd > REF_DATE.slice(5) ? 1 : 0);
  return `${year}-${mmdd}`;
}
const eaBirthIso = (b: string) => {
  const m = b.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : undefined;
};

/**
 * Potencial: jovens têm teto acima do nível atual (mais alto quanto mais novos e mais valorizados);
 * a partir dos 27 anos, o potencial é o próprio nível.
 */
function potentialOf(id: string, ovr: number, age: number, value?: number | null) {
  if (age >= 27) return ovr;
  const noise = (hash(`${id}-pot`) % 600) / 100 - 3; // -3 a +3
  const valueBonus = value ? Math.max(-2, Math.min(3, (Math.log10(value) - 0.6) * 2)) : 0;
  return Math.min(90, Math.max(ovr, Math.round(ovr + (27 - age) * 1.0 + noise + valueBonus)));
}

/** Durabilidade: ritmo individual de declínio. Veteranos ainda em bom nível já provaram durar mais. */
function durabilityOf(id: string, ovr: number, age: number) {
  if (age >= 34 && ovr >= 74) return 0.6;
  return Math.round((0.75 + (hash(`${id}-dur`) % 50) / 100) * 100) / 100;
}

/** Completa nascimento, potencial e durabilidade de um jogador já com overall definido. */
function finishPlayer(p: Player, value?: number | null, birth?: string, potential?: number) {
  const ovr = overallAt(p);
  const age = p.age ?? 26;
  p.birthDate = birth ?? fallbackBirth(p.id, age);
  p.potential = potential ?? potentialOf(p.id, ovr, age, value);
  p.durability = durabilityOf(p.id, ovr, age);
}

/** Escala os atributos que compõem o overall da posição até bater o alvo. */
function fitOverall(p: Player, target: number, exact = false) {
  const keys = (Object.keys(p.attributes) as (keyof Attributes)[]).filter(
    (k) => !["stamina", "weakFoot", "leadership", "aggression"].includes(k) && (p.position === "GK" ? k === "goalkeeping" || k === "passing" || k === "physical" : k !== "goalkeeping"),
  );
  for (let i = 0; i < 25; i++) {
    const cur = overallAt(p);
    if (cur === target) return;
    const k = target / Math.max(1, cur);
    for (const key of keys) p.attributes[key] = clampAttr((p.attributes[key] ?? 50) * k);
  }
  if (!exact) return;
  // O arredondamento dos atributos pode deixar a escala proporcional parada a um ponto do alvo.
  const step = Math.sign(target - overallAt(p));
  while (overallAt(p) !== target) {
    let adjusted = false;
    for (const key of keys) {
      const current = p.attributes[key] ?? 50;
      const next = clampAttr(current + step);
      if (next === current) continue;
      p.attributes[key] = next;
      adjusted = true;
      if (overallAt(p) === target) return;
    }
    if (!adjusted) throw new Error(`Overall ${target} inalcançável para ${p.name}`);
  }
}

// ---------- base EA ----------

interface EaPlayer {
  id: number;
  first: string | null;
  last: string | null;
  common: string | null;
  birth: string;
  ovr: number;
  pos: string;
  team: string | null;
  league: string | null;
  nat: string | null;
  wf: number;
  stats: Record<string, number>;
}

interface Fc27Player extends Pick<EaPlayer, "id" | "birth" | "ovr" | "pos" | "wf" | "stats"> {
  name: string;
  age: number;
  number?: number;
  potential?: number;
}

interface Fc27Snapshot {
  squads: Partial<Record<string, { source: string; players: Fc27Player[] }>>;
  ratings: Record<string, Partial<Record<string, Fc27Player>>>;
}

const fc27: Fc27Snapshot = JSON.parse(readFileSync("raw/ea/fc27.json", "utf8"));
const fc27SquadIds = new Set(Object.values(fc27.squads).flatMap((squad) => squad?.players.map((p) => p.id) ?? []));

const WOMEN = new Set(["NWSL", "Barclays WSL", "Liga F Moeve", "Arkema PL", "GPFBL", "Calcio A Femminile", "Google Pixel Frauen-Bundesliga"]);
const ea: EaPlayer[] = (JSON.parse(readFileSync("raw/ea/fc26.json", "utf8")) as EaPlayer[]).filter((p) => !WOMEN.has(p.league ?? ""));
const eaByName = new Map<string, EaPlayer[]>();
for (const p of ea) {
  const names = new Set([p.common, `${p.first ?? ""} ${p.last ?? ""}`].filter(Boolean).map((n) => norm(n!)));
  for (const n of names) {
    if (!n) continue;
    const arr = eaByName.get(n) ?? [];
    arr.push(p);
    eaByName.set(n, arr);
  }
}
const birthYear = (p: EaPlayer) => Number(p.birth.split("/")[2] ?? p.birth.slice(0, 4)) || Number(p.birth.slice(-4)) || 0;

function eaBirthYear(p: EaPlayer) {
  const m = p.birth.match(/(\d{4})/);
  return m ? Number(m[1]) : birthYear(p);
}

/** Procura o jogador na base da EA pelo nome, conferindo a idade. */
function findEa(name: string, age: number | undefined, fullName?: string): EaPlayer | undefined {
  if (!age) return undefined;
  const full = fullName && norm(fullName) !== norm(name) ? eaByName.get(norm(fullName)) ?? [] : [];
  const short = eaByName.get(norm(name)) ?? [];
  const ageOk = (p: EaPlayer) => Math.abs(2026 - eaBirthYear(p) - age) <= 1;
  // nome completo com idade batendo é confiável
  const byFull = full.filter(ageOk);
  if (byFull.length === 1) return byFull[0];
  // nome curto (ex.: "Alisson", "Danilo") só vale com uma única pessoa dessa idade e nome com 2+ palavras
  const byShort = short.filter(ageOk);
  if (byShort.length === 1 && norm(name).includes(" ")) return byShort[0];
  return undefined;
}

interface Official {
  club: string;
  name: string;
  overall: number;
}
interface ManualRating extends Official {
  overrideFc27?: boolean;
}
const official: Official[] = JSON.parse(readFileSync("raw/ea/brasileirao-fc26.json", "utf8")).players;
const overrides: ManualRating[] = JSON.parse(readFileSync("raw/ratings-overrides.json", "utf8")).players;
/** Ajuste manual (raw/ratings-overrides.json): nome exato no clube. */
const manualRating = (clubId: string, name: string) => overrides.find((o) => o.club === clubId && norm(o.name) === norm(name));

/** Overall oficial do FC 26 para jogadores do Brasileirão (atualização da Copa). */
function officialOverall(clubId: string, p: { name: string; fullName?: string }): number | undefined {
  const n = norm(p.name);
  const f = norm(p.fullName ?? "");
  return official.find((o) => {
    if (o.club !== clubId) return false;
    const on = norm(o.name);
    return n === on || (on.includes(" ") && (n.includes(on) || f.includes(on))) || (!on.includes(" ") && n.split(" ").includes(on));
  })?.overall;
}

const EA_POS: Record<string, Position> = { GK: "GK", CB: "CB", LB: "LB", RB: "RB", LWB: "LB", RWB: "RB", CDM: "CDM", CM: "CM", CAM: "CAM", LM: "LM", RM: "RM", LW: "LW", RW: "RW", ST: "ST", CF: "ST" };

function attrsFromEa(e: Pick<EaPlayer, "stats" | "wf">, pos: Position): Attributes {
  const s = e.stats;
  const gk = pos === "GK";
  const avg = (...k: string[]) => Math.round(k.reduce((a, x) => a + (s[x] ?? 50), 0) / k.length);
  return {
    pace: gk ? avg("acceleration", "sprintSpeed") : s.pac,
    shooting: gk ? avg("finishing", "shotPower") : s.sho,
    passing: gk ? avg("shortPassing", "longPassing", "gkKicking") : s.pas,
    dribbling: gk ? avg("dribbling", "ballControl") : s.dri,
    defending: gk ? avg("standingTackle", "defensiveAwareness") : s.def,
    physical: gk ? avg("strength", "jumping") : s.phy,
    goalkeeping: gk ? avg("gkDiving", "gkHandling", "gkPositioning", "gkReflexes") : avg("gkDiving", "gkReflexes"),
    stamina: s.stamina ?? 70,
    heading: s.headingAccuracy,
    longShots: s.longShots,
    vision: s.vision,
    aggression: s.aggression,
    leadership: avg("composure", "reactions"),
    weakFoot: e.wf,
  };
}

// ---------- estimativa para quem não está no FC 26 ----------

/** Overall estimado pelo valor de mercado (milhões de euros) e idade, calibrado com jogadores do Brasileirão que estão no FC 26. */
/** Ajuste de idade: o valor de mercado despenca para veteranos muito antes do nível técnico. */
const ageAdjust = (a: number) => {
  if (a < 23) return -(23 - a) * 0.6;
  if (a <= 26) return 0;
  if (a <= 29) return (a - 26) * 0.3;
  // dos 30 aos 35 o valor cai mais rápido que o nível; depois dos 35 o nível também cai
  const comp = (Math.min(a, 35) - 29) * 0.9 + 0.9;
  return a > 35 ? comp - (a - 35) * 0.55 : comp;
};

function estimateOverall(value: number | null | undefined, age: number | undefined, fallback: number, position?: string) {
  if (!value || value <= 0) return fallback;
  const a = age ?? 26;
  const gk = position === "GK" ? 1.5 : 0;
  return Math.round(Math.max(55, Math.min(86, CAL.base + CAL.slope * Math.log10(value) + ageAdjust(a) + gk)));
}

/**
 * Piso por titularidade: quem joga a maior parte dos minutos num clube tem nível próximo ao dos titulares desse clube.
 * `level` = média dos 11 melhores do clube; `share` = minutos / minutos do mais utilizado.
 */
function starterFloor(level: number, share: number, age: number | undefined) {
  if (share < 0.35) return 0;
  const veteran = (age ?? 26) > 35 ? ((age ?? 26) - 35) * 0.5 : 0;
  return Math.round(level - 2.5 + share * 4 - veteran);
}
const CAL = { base: 70, slope: 7 };

// ---------- clubes brasileiros pesquisados ----------

interface RawPlayer {
  birthDate?: string;
  name: string;
  fullName?: string;
  number: number;
  position: Position;
  age?: number;
  overall: number;
  pace: number;
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
  physical: number;
  stamina?: number;
  marketValue?: number | null;
  minutes?: number;
  estimated?: boolean;
  /** Atributos pesquisados/ajustados diretamente: usa pace/shooting/etc. como estão, sem reescalar pelo valor de mercado (overall emerge só deles). */
  attributesFixed?: boolean;
}
interface RawClub {
  id: string;
  name: string;
  shortName: string;
  country: string;
  state?: string;
  tier: string;
  colors: { primary: string; secondary: string };
  coach?: string;
  stadium?: string;
  formation: string;
  tactics?: Partial<Tactics>;
  players: RawPlayer[];
  lineup: string[];
}

const DEFAULT_TACTICS: Tactics = { formation: "4-3-3", mentality: 0, pressing: 3, tempo: 3, width: "normal", passingStyle: "mixed", defensiveLine: "medium" };

/** Traduz valores da pesquisa que o motor não conhece (ex.: "possession", "deep"). */
function sanitizeTactics(t: Tactics): Tactics {
  const style: Record<string, Tactics["style"]> = { possession: "tiki-taka", attacking: "balanced", pressing: "gegenpress", "high-press": "gegenpress", "long-ball": "long-ball", counter: "counter", balanced: "balanced", "tiki-taka": "tiki-taka", gegenpress: "gegenpress" };
  const line: Record<string, Tactics["defensiveLine"]> = { deep: "low", low: "low", medium: "medium", high: "high" };
  const width: Record<string, Tactics["width"]> = { narrow: "narrow", normal: "normal", wide: "wide" };
  const pass: Record<string, Tactics["passingStyle"]> = { short: "short", mixed: "mixed", direct: "direct", long: "direct" };
  const int = (v: unknown, min: number, max: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : d);
  return {
    ...t,
    style: style[String(t.style)] ?? "balanced",
    defensiveLine: line[String(t.defensiveLine)] ?? "medium",
    width: width[String(t.width)] ?? "normal",
    passingStyle: pass[String(t.passingStyle)] ?? "mixed",
    mentality: int(t.mentality, -2, 2, 0) as Tactics["mentality"],
    pressing: int(t.pressing, 1, 5, 3),
    tempo: int(t.tempo, 1, 5, 3),
  };
}

const clubs: Record<string, ClubMeta> = {};
const squads: Record<string, TeamData> = {};
const report = { fc27Matched: 0, eaMatched: 0, official: 0, estimated: 0, floored: 0, fixed: 0, calibration: [] as [number, number, number][] };

function baseAttrs(p: RawPlayer, target: number): Attributes {
  const gk = p.position === "GK";
  return {
    pace: gk ? 50 : p.pace || 65,
    shooting: gk ? 25 : p.shooting || 60,
    passing: gk ? 55 : p.passing || 62,
    dribbling: gk ? 35 : p.dribbling || 62,
    defending: gk ? 25 : p.defending || 55,
    physical: gk ? 65 : p.physical || 65,
    goalkeeping: gk ? target : 10,
    stamina: p.stamina ?? 72,
  };
}

const rawClubs: RawClub[] = readdirSync("raw/clubs").map((f) => JSON.parse(readFileSync(`raw/clubs/${f}`, "utf8")));

// calibração: jogadores pesquisados que existem na EA e têm valor de mercado
for (const c of rawClubs)
  for (const p of c.players) {
    const o = officialOverall(c.id, p);
    if (o && p.marketValue) report.calibration.push([o, p.marketValue, p.age ?? 26]);
  }
if (report.calibration.length >= 6) {
  // mínimos quadrados: ovr - ajuste de idade = base + slope * log10(valor)
  const pts = report.calibration.map(([o, v, a]) => [Math.log10(v), o - ageAdjust(a)]);
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  const slope = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / Math.max(1e-6, pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0));
  CAL.slope = Math.max(4, Math.min(10, slope));
  CAL.base = my - CAL.slope * mx;
}

for (const c of rawClubs) {
  const players: Player[] = [];
  // nível do clube: média dos 11 melhores (nota oficial quando existe, estimativa pelo valor nos demais)
  const prelim = c.players.map((p) => officialOverall(c.id, p) ?? estimateOverall(p.marketValue, p.age, p.overall, p.position)).sort((a, b) => b - a);
  const clubLevel = prelim.slice(0, 11).reduce((a, b) => a + b, 0) / Math.min(11, prelim.length);
  const maxMinutes = Math.max(0, ...c.players.map((p) => p.minutes ?? 0));
  const nameToId = new Map<string, string>();
  for (const p of c.players) {
    const id = `${c.id}-${p.number}`;
    nameToId.set(p.name, id);
    const current = fc27.ratings[c.id]?.[p.name];
    const e = current ?? findEa(p.name, p.age, p.fullName);
    const manual = manualRating(c.id, p.name);
    const off = manual?.overrideFc27 ? manual.overall : officialOverall(c.id, p) ?? manual?.overall;
    let player: Player;
    if (p.attributesFixed) {
      report.fixed++;
      player = { id, name: p.name, number: p.number, position: p.position, age: p.age, attributes: baseAttrs(p, p.overall) };
    } else if (current) {
      report.fc27Matched++;
      player = { id, name: p.name, number: p.number, position: p.position, age: p.age, attributes: attrsFromEa(current, p.position) };
      fitOverall(player, manual?.overrideFc27 ? manual.overall : current.ovr, true);
    } else if (off) {
      report.official++;
      player = e
        ? { id, name: p.name, number: p.number, position: p.position, age: p.age, attributes: attrsFromEa(e, p.position) }
        : { id, name: p.name, number: p.number, position: p.position, age: p.age, attributes: baseAttrs(p, off) };
      fitOverall(player, off, manual?.overrideFc27);
    } else if (e) {
      report.eaMatched++;
      player = { id, name: p.name, number: p.number, position: p.position, age: p.age, attributes: attrsFromEa(e, p.position) };
      fitOverall(player, e.ovr);
    } else {
      report.estimated++;
      const est = estimateOverall(p.marketValue, p.age, p.overall, p.position);
      const share = maxMinutes ? (p.minutes ?? 0) / maxMinutes : 0;
      const target = Math.max(est, starterFloor(clubLevel, share, p.age));
      if (target > est) report.floored++;
      player = { id, name: p.name, number: p.number, position: p.position, age: p.age, attributes: baseAttrs(p, target) };
      fitOverall(player, target);
    }
    finishPlayer(player, p.marketValue, p.birthDate ?? (e ? eaBirthIso(e.birth) : undefined), p.attributesFixed ? undefined : current?.potential);
    players.push(player);
  }
  const formation = FORMATIONS[c.formation] ? c.formation : "4-3-3";
  const tactics = sanitizeTactics({ ...DEFAULT_TACTICS, ...c.tactics, formation } as Tactics);
  let lineup = c.lineup.map((n) => nameToId.get(n) ?? "");
  const team: TeamData = { id: c.id, name: c.name, shortName: c.shortName, colors: c.colors, tactics, lineup, players };
  if (lineup.some((x) => !x) || new Set(lineup).size !== 11) lineup = autoLineup(team, formation);
  team.lineup = lineup;
  squads[c.id] = team;
  clubs[c.id] = { id: c.id, name: c.name, shortName: c.shortName, country: "BRA", state: c.state, tier: c.tier, colors: c.colors, coach: c.coach, stadium: c.stadium };
}

// ---------- competições ----------

interface RawParticipant {
  id: string;
  name: string;
  country: string;
  state?: string;
  tier?: string;
}
interface RawPhase {
  name: string;
  type: "league" | "groups" | "knockout";
  legs?: number;
  dates?: string[];
  entrants?: string[];
  groups?: { name: string; clubs: string[] }[];
  groupsCount?: number;
  ties?: string[][];
}
interface RawComp {
  id: string;
  name: string;
  type: string;
  startDate: string | null;
  endDate: string | null;
  format?: { phases?: RawPhase[]; groups?: { name: string; clubs: string[] }[] };
  participants: RawParticipant[];
}

const minor: RawParticipant[] = JSON.parse(readFileSync("raw/competitions/brazil-minor-clubs.json", "utf8"));
const foreign: RawParticipant[] = JSON.parse(readFileSync("raw/competitions/foreign-clubs.json", "utf8"));

const STRENGTH: Record<string, number> = { B: 65, C: 61, D: 57, state: 55 };
const COUNTRY_STRENGTH: Record<string, number> = {
  ARG: 69, URU: 66, COL: 66, CHI: 65, PAR: 65, ECU: 66, PER: 63, BOL: 61, VEN: 61, MEX: 70,
  ENG: 82, ESP: 80, POR: 74, GER: 80, ITA: 78, FRA: 77, NED: 72, BEL: 70, NOR: 62, TUR: 69, UKR: 65, CZE: 60, SVK: 56, GRE: 61, AUT: 61, AZE: 50,
};

function palette(id: string) {
  const colors = ["#1d4ed8", "#b91c1c", "#15803d", "#7c3aed", "#0f766e", "#c2410c", "#334155", "#a16207", "#be185d", "#0369a1"];
  return { primary: colors[hash(id) % colors.length], secondary: "#f8fafc" };
}
const shortOf = (name: string) =>
  norm(name)
    .replace(/^(ec|sc|fc|ca|cr|se|ac|cd|club|clube|esporte|sport|associacao|atletico|deportivo) /, "")
    .replace(/ /g, "")
    .slice(0, 3)
    .toUpperCase();

function addMeta(p: RawParticipant) {
  if (clubs[p.id]) return;
  const tier = p.country === "BRA" ? p.tier ?? "state" : "foreign";
  clubs[p.id] = {
    id: p.id,
    name: p.name,
    shortName: shortOf(p.name),
    country: p.country,
    state: p.state,
    tier,
    colors: palette(p.id),
    strength: p.country === "BRA" ? STRENGTH[tier] ?? 55 : COUNTRY_STRENGTH[p.country] ?? 66,
  };
}
for (const p of minor) addMeta({ ...p, country: "BRA" });
for (const p of foreign) addMeta(p);

// ---------- elencos estrangeiros pela base da EA ----------

const eaTeams = new Map<string, EaPlayer[]>();
for (const p of ea) if (p.team) eaTeams.set(p.team, [...(eaTeams.get(p.team) ?? []), p]);
const eaTeamByNorm = new Map([...eaTeams.keys()].map((t) => [norm(t), t]));

const TEAM_ALIASES: Record<string, string> = {
  "liga-de-quito": "LDU Quito",
  "ldu-quito": "LDU Quito",
  "atletico-nacional": "Atl. Nacional",
  "independiente-del-valle": "IDV",
  "universidad-de-chile": "U. de Chile",
  "universidad-catolica": "U. Católica",
  "deportivo-tachira": "Dep. Táchira",
  "psg": "Paris SG",
  "atletico-bucaramanga": "Bucaramanga",
  "san-antonio-bulo-bulo": "San Antonio",
  "academia-puerto-cabello": "Puerto Cabello",
  "caracas": "Caracas FC",
  "melgar": "FBC Melgar",
  "nacional-potosi": "Nacional Potosí",
  "gv-san-jose": "GV San José",
  "argentinos-juniors": "Argentinos Jrs.",
  "deportivo-riestra": "Dep. Riestra",
  "independiente-rivadavia": "Ind. Rivadavia",
  "boston-river": "Boston River",
  "once-caldas": "Once Caldas",
  "al-ahli": "Al Ahli",
  inter: "Lombardia FC", // Inter sem licença na EA
  "bodo-glimt": "FK Bodø/Glimt",
};

// ligas da EA onde cada país pode aparecer (evita casar o Liverpool do Uruguai com o da Inglaterra)
const COUNTRY_LEAGUES: Record<string, string[]> = {
  ARG: ["LPF", "Libertadores", "Sudamericana"],
  CHI: ["Liga Chile", "Libertadores", "Sudamericana"],
  FRA: ["Ligue 1 McDonald's"],
  ENG: ["Premier League"],
  ESP: ["LALIGA EA SPORTS"],
  POR: ["Liga Portugal"],
  KSA: ["ROSHN Saudi League"],
  NZL: ["A-League"],
  GER: ["Bundesliga"],
  ITA: ["Serie A Enilive"],
  UKR: ["Ukrayina Liha"],
  TUR: ["Trendyol Süper Lig"],
  CZE: ["Česká Liga"],
  GRE: ["Hellas Liga"],
  AUT: ["Ö. Bundesliga"],
  NOR: ["Eliteserien"],
  BEL: ["1A Pro League"],
  NED: ["Eredivisie"],
};
const teamLeagues = new Map<string, Set<string>>();
for (const p of ea) if (p.team && p.league) (teamLeagues.get(p.team) ?? teamLeagues.set(p.team, new Set()).get(p.team)!).add(p.league);

function eaTeamFor(meta: ClubMeta): string | undefined {
  const allowed = COUNTRY_LEAGUES[meta.country] ?? ["Libertadores", "Sudamericana"];
  const ok = (label: string) => [...(teamLeagues.get(label) ?? [])].some((l) => allowed.includes(l));
  const alias = TEAM_ALIASES[meta.id];
  if (alias && eaTeams.has(alias) && ok(alias)) return alias;
  const n = norm(meta.name);
  const exact = eaTeamByNorm.get(n);
  if (exact && ok(exact)) return exact;
  // nome contido (ex.: "Club Atlético River Plate" x "River Plate")
  for (const [k, v] of eaTeamByNorm) if (k.length > 4 && (k.includes(n) || n.includes(k)) && ok(v)) return v;
  return undefined;
}

const unmatchedForeign: string[] = [];
function pickFormation(team: TeamData) {
  let best = "4-3-3";
  let bestScore = -1;
  for (const f of ["4-3-3", "4-2-3-1", "4-4-2", "3-5-2", "4-1-2-1-2", "5-3-2"]) {
    const lu = autoLineup(team, f);
    const slots = FORMATIONS[f];
    const s = lu.reduce((a, id, i) => a + overallAt(team.players.find((p) => p.id === id)!, slots[i]), 0);
    if (s > bestScore) {
      bestScore = s;
      best = f;
    }
  }
  return best;
}

function eaSquad(meta: ClubMeta, roster: readonly (EaPlayer | Fc27Player)[]): TeamData {
  const sorted = [...roster].sort((a, b) => b.ovr - a.ovr);
  // Reserve as camisas publicadas antes de preencher números vazios ou repetidos.
  const reserved = new Set(sorted.flatMap((p) => "name" in p && p.number ? [p.number] : []));
  const used = new Set<number>();
  const players: Player[] = sorted.map((e) => {
    const position = EA_POS[e.pos] ?? "CM";
    const current = "name" in e ? e : undefined;
    let number = current?.number ?? 0;
    if (!number || used.has(number)) {
      number = 1;
      while (used.has(number) || reserved.has(number)) number++;
    }
    used.add(number);
    const name = "name" in e ? e.name : e.common ?? `${e.first ?? ""} ${e.last ?? ""}`.trim();
    const birth = eaBirthIso(e.birth);
    const age = birth ? Number(REF_DATE.slice(0, 4)) - Number(birth.slice(0, 4)) - (birth.slice(5) > REF_DATE.slice(5) ? 1 : 0)
      : "name" in e ? e.age : 2026 - eaBirthYear(e);
    const p: Player = { id: `${meta.id}-ea${e.id}`, name, number, position, age, attributes: attrsFromEa(e, position) };
    fitOverall(p, e.ovr, Boolean(current));
    finishPlayer(p, undefined, birth, current?.potential);
    return p;
  });
  let goalkeepers = players.filter((p) => p.position === "GK").length;
  if (players.length < 20 || goalkeepers < 2) {
    // completa elencos curtos da EA com jogadores gerados no nível do time
    const avg = Math.round(players.reduce((a, p) => a + overallAt(p), 0) / players.length);
    const filler = generateSquad({ ...meta, strength: avg - 3 }).players;
    for (const f of filler) {
      if (players.length >= 20 && goalkeepers >= 2) break;
      if (players.length >= 20 && f.position !== "GK") continue;
      const have = players.filter((p) => p.position === f.position).length;
      if (have >= 2) continue;
      let number = 30;
      while (used.has(number)) number++;
      used.add(number);
      const fp = { ...f, number };
      finishPlayer(fp);
      players.push(fp);
      if (f.position === "GK") goalkeepers++;
    }
  }
  const team: TeamData = { id: meta.id, name: meta.name, shortName: meta.shortName, colors: meta.colors, tactics: { ...DEFAULT_TACTICS }, lineup: [], players };
  team.tactics.formation = pickFormation(team);
  team.lineup = autoLineup(team, team.tactics.formation);
  return team;
}

// ---------- normalização das temporadas ----------

const WEEKEND = [0, 6];
const MIDWEEK = [2, 3, 4];

function windowFor(comp: RawComp, i: number, n: number, dates: string[] | undefined, year: number): [string, string] {
  const start = comp.startDate ?? `${year}-02-01`;
  const end = comp.endDate ?? `${year}-11-30`;
  if (dates?.length) return [dates[0], dates[dates.length - 1] > dates[0] ? dates[dates.length - 1] : addDaysStr(dates[0], 10)];
  const s = new Date(`${start}T12:00:00Z`).getTime();
  const e = new Date(`${end}T12:00:00Z`).getTime();
  const span = (e - s) / n;
  const toStr = (t: number) => new Date(t).toISOString().slice(0, 10);
  return [toStr(s + span * i), toStr(s + span * (i + 1) - 86400000)];
}
function addDaysStr(s: string, n: number) {
  const d = new Date(`${s}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function shiftYearStr(s: string, n: number) {
  const d = new Date(`${s}T12:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + n);
  return d.toISOString().slice(0, 10);
}

/** Troca clubes que vieram de fases anteriores (na vida real) por vagas "vencedores da fase X". */
function refsForEarlier(clubs: string[], earlier: Map<string, number>, compId: string, pick: "winners" | "losers" = "winners", fromComp?: string): EntrantRef[] {
  return clubs.map((id) => {
    const ph = earlier.get(id);
    return ph === undefined ? id : { comp: fromComp ?? compId, phase: ph, pick };
  });
}

function drawGroups(clubs: EntrantRef[], count: number, seed: string): { name: string; clubs: EntrantRef[] }[] {
  const arr = [...clubs].sort((a, b) => hash(seed + JSON.stringify(a)) - hash(seed + JSON.stringify(b)));
  const groups = Array.from({ length: count }, (_, i) => ({ name: String.fromCharCode(65 + i), clubs: [] as EntrantRef[] }));
  arr.forEach((c, i) => groups[i % count].clubs.push(c));
  return groups;
}

const PRIZES: Record<string, CompDef["prize"]> = {
  "brasileirao-a": { participation: 0, perWin: 0.4, champion: 10 },
  "brasileirao-b": { participation: 0, perWin: 0.2, champion: 5 },
  "brasileirao-c": { participation: 0, perWin: 0.1, champion: 2 },
  "copa-do-brasil": { participation: 0.5, perWin: 0.8, champion: 15 },
  libertadores: { participation: 3, perWin: 0.9, champion: 22 },
  "sul-americana": { participation: 1, perWin: 0.4, champion: 7 },
  supercopa: { participation: 1, perWin: 0, champion: 3 },
  recopa: { participation: 1, perWin: 0, champion: 2 },
  intercontinental: { participation: 3, perWin: 3, champion: 10 },
  "champions-league": { participation: 2, perWin: 1.2, champion: 20 },
};

function normalizeSeason(year: number, prev?: { raw: RawComp[]; year: number }): SeasonDef {
  const raw: RawComp[] = JSON.parse(readFileSync(`raw/competitions/${year}.json`, "utf8")).competitions;
  const byId = new Map(raw.map((c) => [c.id, c]));
  const prevById = new Map((prev?.raw ?? []).map((c) => [c.id, c]));
  const out: CompDef[] = [];
  for (const c of raw) for (const p of c.participants) addMeta(p);

  for (const c0 of raw) {
    // completa datas e formato ausentes com a edição anterior
    const p0 = prevById.get(c0.id);
    const c: RawComp = {
      ...c0,
      startDate: c0.startDate ?? (p0?.startDate ? shiftYearStr(p0.startDate, 1) : null),
      endDate: c0.endDate ?? (p0?.endDate ? shiftYearStr(p0.endDate, 1) : null),
      format: c0.format?.phases?.length ? c0.format : p0?.format ?? c0.format,
    };
    const parts = c.participants.map((p) => p.id);
    const nationalLeagues = new Set(["brasileirao-a", "brasileirao-b", "brasileirao-c", "premier-league", "laliga", "liga-portugal"]);
    const kind: CompDef["kind"] =
      nationalLeagues.has(c.id) ? "national-league" : c.id === "copa-do-brasil" ? "national-cup" : ["libertadores", "sul-americana", "recopa", "champions-league"].includes(c.id) ? "continental" : c.id === "supercopa" ? "super" : c.id === "intercontinental" ? "world" : "state";
    const short: Record<string, string> = { "brasileirao-a": "Brasileirão", "brasileirao-b": "Série B", "brasileirao-c": "Série C", "premier-league": "Premier League", laliga: "LaLiga", "liga-portugal": "Liga Portugal", "copa-do-brasil": "Copa do Brasil", libertadores: "Libertadores", "sul-americana": "Sul-Americana", supercopa: "Supercopa", recopa: "Recopa", intercontinental: "Intercontinental", "champions-league": "Champions League" };
    const rawPhases = c.format?.phases ?? [];
    let phases: PhaseDef[] = [];

    if (nationalLeagues.has(c.id)) {
      phases = [{ type: "league", name: "Pontos corridos", clubs: parts, double: true, window: [c.startDate ?? `${year}-01-28`, c.endDate ?? `${year}-12-02`], days: [0, 3, 6] }];
    } else if (c.id === "supercopa") {
      const d = c.startDate ?? `${year}-02-01`;
      phases = [{ type: "knockout", name: "Final", legs: 1, fixedTies: [[parts[0], parts[1]]], window: [d, d], days: [] }];
    } else if (c.id === "recopa") {
      const dates = rawPhases[0]?.dates ?? [c.startDate ?? `${year}-02-19`, c.endDate ?? `${year}-02-26`];
      phases = [{ type: "knockout", name: "Final", legs: 2, fixedTies: [[parts[0], parts[1]]], window: [dates[0], dates[dates.length - 1]], days: [] }];
    } else if (c.id === "intercontinental") {
      const src = c.participants.length ? c : p0 ?? c;
      const conf = (p: RawParticipant) =>
        p.country === "BRA" || ["ARG", "URU", "COL", "CHI", "PAR", "ECU", "PER", "BOL", "VEN"].includes(p.country)
          ? "CONMEBOL"
          : ["MEX", "USA", "CAN", "CRC", "HON", "PAN"].includes(p.country)
            ? "CONCACAF"
            : ["RSA", "EGY", "MAR", "TUN", "ALG", "NGA"].includes(p.country)
              ? "CAF"
              : ["NZL", "FIJ", "PNG", "TAH", "NCL"].includes(p.country)
                ? "OFC"
                : ["KSA", "JPN", "KOR", "QAT", "UAE", "IRN", "AUS", "CHN"].includes(p.country)
                  ? "AFC"
                  : "UEFA";
      const role = (r: string) => src.participants.find((p) => conf(p) === r)?.id;
      const dates = (src.format?.phases ?? []).map((p) => (p.dates?.[0] ? shiftYearStr(p.dates[0], year - (src === c ? year : year - 1)) : `${year}-12-10`));
      const win = (i: number): [string, string] => [dates[i] ?? `${year}-12-10`, dates[i] ?? `${year}-12-10`];
      const liberta: EntrantRef = { comp: "libertadores", phase: 7, pick: "winners" };
      const w = (phase: number): EntrantRef => ({ comp: "intercontinental", phase, pick: "winners" });
      phases = [
        { type: "knockout", name: "Primeira fase (AFC x OFC)", legs: 1, fixedTies: [[role("AFC")!, role("OFC")!]], window: win(0), days: [] },
        { type: "knockout", name: "Copa África-Ásia-Pacífico", legs: 1, fixedTies: [[role("CAF")!, w(0)]], window: win(1), days: [] },
        { type: "knockout", name: "Derby das Américas", legs: 1, fixedTies: [[liberta, role("CONCACAF")!]], window: win(2), days: [] },
        { type: "knockout", name: "Challenger Cup", legs: 1, fixedTies: [[w(2), w(1)]], window: win(3), days: [] },
        { type: "knockout", name: "Final", legs: 1, fixedTies: [[role("UEFA")!, w(3)]], window: win(4), days: [] },
      ];
    } else if (c.id === "champions-league") {
      // participantes já vêm na ordem dos potes (9 por pote); fase de liga + repescagem + mata-mata
      phases = [
        { type: "swiss", name: "Fase de liga", clubs: parts, gamesPerClub: 8, advanceDirect: 8, playoffPool: 16, window: [c.startDate ?? `${year}-02-15`, `${year}-07-15`], days: MIDWEEK },
        {
          type: "knockout",
          name: "Repescagem",
          legs: 2,
          fixedTies: Array.from({ length: 8 }, (_, i) => [{ comp: c.id, phase: 0, rank: 9 + i }, { comp: c.id, phase: 0, rank: 24 - i }]) as [EntrantRef, EntrantRef][],
          window: [`${year}-07-25`, `${year}-08-10`],
          days: MIDWEEK,
        },
        { type: "knockout", name: "Oitavas de final", legs: 2, entrants: [{ comp: c.id, phase: 0 }], seedEntrants: true, window: [`${year}-08-20`, `${year}-09-10`], days: MIDWEEK },
        { type: "knockout", name: "Quartas de final", legs: 2, window: [`${year}-09-20`, `${year}-10-05`], days: MIDWEEK },
        { type: "knockout", name: "Semifinal", legs: 2, window: [`${year}-10-15`, `${year}-10-30`], days: MIDWEEK },
        { type: "knockout", name: "Final", legs: 1, window: [`${year}-11-15`, `${year}-11-15`], days: [] },
      ];
    } else if (c.id === "libertadores" || c.id === "sul-americana") {
      const earlier = new Map<string, number>();
      rawPhases.forEach((p, i) => {
        if (p.type === "groups") return;
        for (const e of p.entrants ?? []) if (!earlier.has(e)) earlier.set(e, i);
      });
      const groupsIdx = rawPhases.findIndex((p) => p.type === "groups");
      const libRaw = byId.get("libertadores");
      const libEarlier = new Map<string, number>();
      (libRaw?.format?.phases ?? []).forEach((p, i) => {
        if (p.type !== "groups") for (const e of p.entrants ?? []) if (!libEarlier.has(e)) libEarlier.set(e, i);
      });
      const libGroupsIdx = (libRaw?.format?.phases ?? []).findIndex((p) => p.type === "groups");
      rawPhases.forEach((p, i) => {
        const window = windowFor(c, i, rawPhases.length, p.dates, year);
        const days = MIDWEEK;
        if (p.type === "groups") {
          let groups = p.groups ?? [];
          const direct = parts.filter((id) => !earlier.has(id) && !(c.id === "sul-americana" && libEarlier.has(id)));
          const complete = groups.length === 8 && groups.every((g) => g.clubs.length === 4);
          let defGroups: { name: string; clubs: EntrantRef[] }[];
          if (complete) {
            defGroups = groups.map((g) => ({
              name: g.name,
              clubs: g.clubs.map((id) => {
                if (earlier.has(id)) return { comp: c.id, phase: groupsIdx - 1, pick: "winners" } as EntrantRef;
                if (c.id === "sul-americana" && libEarlier.has(id) && libGroupsIdx > 0) return { comp: "libertadores", phase: libGroupsIdx - 1, pick: "losers" } as EntrantRef;
                return id;
              }),
            }));
          } else {
            // grupos ainda não sorteados: sorteio próprio com as vagas das fases anteriores
            const prevPhase = rawPhases[groupsIdx - 1];
            const prevSlots = prevPhase ? Math.max(0, 32 - direct.length - (c.id === "sul-americana" ? 4 : 0)) : 0;
            const refs: EntrantRef[] = [
              ...direct.slice(0, 32),
              ...Array.from({ length: prevSlots }, () => ({ comp: c.id, phase: groupsIdx - 1, pick: "winners" }) as EntrantRef),
              ...(c.id === "sul-americana" && libGroupsIdx > 0 ? Array.from({ length: 4 }, () => ({ comp: "libertadores", phase: libGroupsIdx - 1, pick: "losers" }) as EntrantRef) : []),
            ].slice(0, 32);
            defGroups = drawGroups(refs, 8, `${c.id}${year}`);
            groups = [];
          }
          phases.push({ type: "groups", name: p.name, groups: defGroups, double: true, advance: c.id === "sul-americana" ? 2 : 2, window, days });
        } else {
          const isPlayoff = c.id === "sul-americana" && i === groupsIdx + 1;
          const isR16Sula = c.id === "sul-americana" && i === groupsIdx + 2;
          let entrants: EntrantRef[] | undefined = i < groupsIdx ? (p.entrants ?? []) : undefined;
          let fromPrevious: boolean | undefined;
          if (isPlayoff) {
            fromPrevious = false;
            entrants = [
              ...Array.from({ length: 8 }, () => ({ comp: c.id, phase: groupsIdx, rank: 2 }) as EntrantRef),
              ...Array.from({ length: 8 }, () => ({ comp: "libertadores", phase: libGroupsIdx, rank: 3 }) as EntrantRef),
            ];
          } else if (isR16Sula) {
            entrants = Array.from({ length: 8 }, () => ({ comp: c.id, phase: groupsIdx, rank: 1 }) as EntrantRef);
          }
          // confrontos já sorteados (com "vencedor E1" etc.)
          let fixedTies: [EntrantRef, EntrantRef][] | undefined;
          if (p.ties?.length && i < groupsIdx) {
            fixedTies = p.ties.map(
              (t) => t.map((x) => (x.startsWith("vencedor") ? ({ comp: c.id, phase: i - 1, pick: "winners" } as EntrantRef) : x)) as [EntrantRef, EntrantRef],
            );
          }
          if (i === 0 || (i < groupsIdx && fixedTies)) fromPrevious = fixedTies ? undefined : false;
          phases.push({
            type: "knockout",
            name: p.name,
            legs: (p.legs === 2 ? 2 : 1) as 1 | 2,
            entrants: fixedTies ? undefined : entrants,
            fromPrevious: i === 0 ? false : fromPrevious,
            fixedTies,
            window,
            days,
          });
        }
      });
      // a fase de grupos recebe os classificados das preliminares pelas referências, não pela fase anterior
    } else if (c.id === "copa-do-brasil") {
      const tplPhases = rawPhases.length ? rawPhases : (p0?.format?.phases ?? []);
      const known = new Set(tplPhases.flatMap((p) => p.entrants ?? []));
      const complete = parts.every((id) => known.has(id) || !parts.length);
      let entrantsByPhase: string[][] = tplPhases.map((p) => p.entrants ?? []);
      if (!complete && p0) {
        // edição sem fases definidas: distribui os participantes pela força, nas mesmas quantidades da anterior
        const counts = (p0.format?.phases ?? []).map((p) => (p.entrants ?? []).length);
        const rank = (id: string) => ({ A: 0, B: 1, C: 2, D: 3, state: 4 })[clubs[id]?.tier as "A"] ?? 4;
        const sorted = [...parts].sort((a, b) => rank(a) - rank(b) || hash(a) - hash(b));
        entrantsByPhase = counts.map(() => []);
        for (let i = counts.length - 1; i >= 0; i--) entrantsByPhase[i] = sorted.splice(0, counts[i]);
        if (sorted.length) entrantsByPhase[0].push(...sorted);
      }
      tplPhases.forEach((p, i) => {
        phases.push({
          type: "knockout",
          name: p.name,
          legs: (p.legs === 2 ? 2 : 1) as 1 | 2,
          entrants: entrantsByPhase[i],
          fromPrevious: i === 0 ? false : undefined,
          window: windowFor(c, i, tplPhases.length, rawPhases.length ? p.dates : undefined, year),
          days: MIDWEEK,
        });
      });
    } else {
      // estaduais: fase de classificação (pontos corridos ou grupos) + mata-mata
      const ko = rawPhases.filter((p) => p.type === "knockout");
      const first = rawPhases.find((p) => p.type !== "knockout") ?? { name: "Primeira fase", type: "league" as const };
      const koSize = ko.length >= 3 ? 8 : ko.length === 2 ? 4 : 2;
      const total = 1 + ko.length;
      const start = c.startDate ?? `${year}-01-10`;
      const end = c.endDate ?? `${year}-03-08`;
      const s = new Date(`${start}T12:00:00Z`).getTime();
      const e = new Date(`${end}T12:00:00Z`).getTime();
      const firstEnd = s + (e - s) * 0.62;
      const toStr = (t: number) => new Date(t).toISOString().slice(0, 10);
      const groupsRaw = c.format?.groups;
      if (first.type === "groups") {
        const count = groupsRaw?.length || (first as RawPhase).groupsCount || 2;
        const groups = groupsRaw?.length ? groupsRaw.map((g) => ({ name: g.name, clubs: g.clubs as EntrantRef[] })) : drawGroups(parts, count, `${c.id}${year}`);
        phases.push({ type: "groups", name: first.name, groups, double: false, advance: Math.max(1, Math.floor(koSize / groups.length)), window: [start, toStr(firstEnd)], days: [0, 3, 6] });
      } else {
        phases.push({ type: "league", name: first.name, clubs: parts, double: false, advance: koSize, window: [start, toStr(firstEnd)], days: [0, 3, 6] });
      }
      ko.forEach((p, i) => {
        const span = (e - firstEnd) / ko.length;
        phases.push({ type: "knockout", name: p.name, legs: (p.legs === 2 ? 2 : 1) as 1 | 2, window: [toStr(firstEnd + span * i + 86400000), toStr(firstEnd + span * (i + 1))], days: [0, 3, 6] });
      });
      void total;
    }
    out.push({ id: c.id, name: c.name, short: short[c.id] ?? c.name.replace(/^Campeonato /, ""), kind, phases, prize: PRIZES[c.id] ?? { participation: 0.3, perWin: 0.1, champion: 1.5 } });
  }
  return { year, competitions: out.filter((c) => c.phases.length) };
}

const raw2026: RawComp[] = JSON.parse(readFileSync("raw/competitions/2026.json", "utf8")).competitions;
const seasons: Record<number, SeasonDef> = { 2026: normalizeSeason(2026), 2027: normalizeSeason(2027, { raw: raw2026, year: 2026 }) };

// Força de geração calibrada pelo overall dos elencos mais fracos da Liga Portugal.
const GENERATED_SQUAD_STRENGTH: Record<string, number> = {
  "liga-portugal-avs-futebol-sad": 62,
  "liga-portugal-cd-tondela": 63,
};

// Elencos publicados no FC 27; FC 26 e geração ainda cobrem clubes ausentes da edição nova.
for (const meta of Object.values(clubs)) {
  if (squads[meta.id] || meta.country === "BRA") continue;
  const current = fc27.squads[meta.id];
  const label = current ? undefined : eaTeamFor(meta);
  const historical = (label ? eaTeams.get(label) ?? [] : []).filter((p) => !fc27SquadIds.has(p.id));
  if (current || historical.length >= 10) {
    squads[meta.id] = eaSquad(meta, current?.players ?? historical.sort((a, b) => b.ovr - a.ovr).slice(0, 26));
    const top = squads[meta.id].players.map((p) => overallAt(p)).sort((a, b) => b - a).slice(0, 14);
    meta.strength = Math.round(top.reduce((a, b) => a + b, 0) / top.length);
  } else if (["ENG", "ESP", "POR"].includes(meta.country)) {
    meta.strength = GENERATED_SQUAD_STRENGTH[meta.id] ?? meta.strength;
    squads[meta.id] = generateSquad(meta);
    unmatchedForeign.push(`${meta.id} (${meta.name}, ${meta.country}; elenco gerado)`);
  } else unmatchedForeign.push(`${meta.id} (${meta.name}, ${meta.country})`);
}

mkdirSync("dist", { recursive: true });
writeFileSync("dist/world.json", JSON.stringify({ clubs, squads, seasons }));
const size = readFileSync("dist/world.json").length;
console.log(`clubes: ${Object.keys(clubs).length}, elencos reais: ${Object.keys(squads).length}, tamanho ${(size / 1024).toFixed(0)} KB`);
console.log(`elencos FC 27: ${Object.keys(fc27.squads).length}; Brasileirão: ${report.fc27Matched} notas do FC 27, ${report.official} referências e ajustes, ${report.eaMatched} notas do FC 26, ${report.fixed} atributos fixos, ${report.estimated} estimados (${report.floored} com piso de titular); calibração (${report.calibration.length} pontos): base ${CAL.base.toFixed(1)}, inclinação ${CAL.slope.toFixed(2)}`);
console.log(`estrangeiros sem elenco na EA (${unmatchedForeign.length}): ${unmatchedForeign.join("; ")}`);
const strengthOf = (t: TeamData) => {
  const top = t.players.map((p) => overallAt(p)).sort((a, b) => b - a).slice(0, 14);
  return (top.reduce((a, b) => a + b, 0) / top.length).toFixed(1);
};
console.log(
  Object.values(squads)
    .filter((t) => clubs[t.id].country === "BRA")
    .map((t) => [t.shortName, strengthOf(t), t.players.map((p) => `${p.name.split(" ").pop()} ${overallAt(p)}`).sort((a, b) => Number(b.split(" ").pop()) - Number(a.split(" ").pop())).slice(0, 4).join(", ")])
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .map((x) => x.join(" | "))
    .join("\n"),
);
for (const y of [2026, 2027]) console.log(y, seasons[y].competitions.map((c) => `${c.id}:${c.phases.length}`).join(" "));

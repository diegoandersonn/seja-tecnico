import type { MatchResult, Position, TeamData } from "../types";
import type { SquadStatus } from "../season";

/** Clube do "mundo" da carreira. Os que não têm elenco real recebem um elenco gerado pela força. */
export interface ClubMeta {
  id: string;
  name: string;
  shortName: string;
  country: string;
  state?: string;
  /** "A" (Série A), "B", "C", "D", "state" (só estadual) ou "foreign" */
  tier: string;
  colors: { primary: string; secondary: string };
  coach?: string;
  stadium?: string;
  /** overall médio usado para gerar o elenco quando não há elenco real */
  strength?: number;
}

/**
 * Referência a um participante: id de clube ou vaga vinda de outra fase/competição.
 * `rank`: posição na tabela/grupo (1 = primeiro). `pick`: vencedores ou perdedores de um mata-mata.
 */
export type EntrantRef = string | { comp: string; phase: number; rank?: number; pick?: "winners" | "losers" };

interface PhaseBase {
  name: string;
  /** janela de datas [início, fim] no formato AAAA-MM-DD */
  window: [string, string];
  /** dias da semana permitidos (0 = domingo) */
  days: number[];
}

export interface LeaguePhaseDef extends PhaseBase {
  type: "league";
  clubs: EntrantRef[];
  double: boolean;
  /** quantos avançam para a fase seguinte */
  advance?: number;
}

export interface GroupsPhaseDef extends PhaseBase {
  type: "groups";
  groups: { name: string; clubs: EntrantRef[] }[];
  double: boolean;
  advance: number;
}

export interface KnockoutPhaseDef extends PhaseBase {
  type: "knockout";
  legs: 1 | 2;
  /** classificados da fase anterior entram automaticamente (padrão: true) */
  fromPrevious?: boolean;
  /** participantes que entram diretamente nesta fase */
  entrants?: EntrantRef[];
  /**
   * `entrants` são cabeças de chave: enfrentam os classificados da fase anterior
   * (metade de cima x metade de baixo), nunca se cruzando entre si. Ex.: os 8
   * classificados direto da fase de liga x os 8 vencedores da repescagem.
   */
  seedEntrants?: boolean;
  /** confrontos definidos (ex.: Supercopa, Recopa) */
  fixedTies?: [EntrantRef, EntrantRef][];
}

/**
 * Fase de liga única por potes de força (formato da Champions League desde 2024/25):
 * cada clube joga `gamesPerClub` jogos (2 por pote), sem todos-contra-todos.
 * `clubs` já vem ordenado por pote (os primeiros `clubs.length / (gamesPerClub / 2)`
 * formam o pote 1, e assim por diante).
 */
export interface SwissPhaseDef extends PhaseBase {
  type: "swiss";
  clubs: EntrantRef[];
  gamesPerClub: number;
  /** quantos classificam direto (1º..N) para a fase seguinte */
  advanceDirect: number;
  /** quantos disputam a repescagem (N+1..N+playoffPool), precisa ser par */
  playoffPool: number;
}

export type PhaseDef = LeaguePhaseDef | GroupsPhaseDef | KnockoutPhaseDef | SwissPhaseDef;

export type CompKind = "national-league" | "national-cup" | "continental" | "state" | "super" | "world";

export interface CompDef {
  id: string;
  name: string;
  short: string;
  kind: CompKind;
  phases: PhaseDef[];
  /** premiação em milhões: participação, por vitória e campeão */
  prize?: { participation: number; perWin: number; champion: number };
}

export interface SeasonDef {
  year: number;
  competitions: CompDef[];
}

export interface Row {
  id: string;
  p: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  pts: number;
  form: string;
}

export interface Tie {
  a: string;
  b: string | null;
  fixtures: string[];
  winner?: string;
  agg?: [number, number];
  pens?: [number, number];
}

export interface PhaseState {
  started: boolean;
  done: boolean;
  clubs: string[];
  table?: Row[];
  groups?: { name: string; clubs: string[]; table: Row[] }[];
  ties?: Tie[];
}

export interface CompState {
  id: string;
  year: number;
  def: CompDef;
  phase: number;
  phases: PhaseState[];
  champion?: string;
  runnerUp?: string;
  done: boolean;
  /** estatísticas por jogador: [gols, assistências, jogos, soma das notas] */
  stats: Record<string, [number, number, number, number]>;
}

export interface FixtureScore {
  h: number;
  a: number;
  ph?: number;
  pa?: number;
  et?: boolean;
}

export interface Fixture {
  id: string;
  comp: string;
  phase: number;
  group?: number;
  tie?: number;
  leg?: number;
  round: number;
  date: string;
  home: string;
  away: string;
  s?: FixtureScore;
  /** tática usada pelo usuário (para o histórico por tática) */
  tac?: string;
  /** resultado completo (só nos jogos do usuário, sem animação) */
  r?: MatchResult;
}

export interface SeasonHistory {
  year: number;
  titles: string[];
  leaguePos: number;
  competitions?: { id: string; name: string; campaign: string }[];
  squad?: {
    id: string;
    name: string;
    number: number;
    position: Position;
    overall: number;
    age?: number;
    goals: number;
    assists: number;
    appearances: number;
    rating: number;
  }[];
}

export interface TransferListing {
  clubId: string;
  windowEnd: string;
  minPrice?: number;
}

export interface TransferOffer {
  id: number;
  playerId: string;
  playerName: string;
  sellerClubId: string;
  buyerClubId: string;
  price: number;
  playersIn: string[];
  exchangeNames?: string[];
  origin: "listing" | "unsolicited" | "human";
  status: "pending" | "scheduled" | "completed" | "rejected" | "expired" | "withdrawn" | "cancelled";
  round: number;
  turnClubId: string;
  date: string;
  expiresDate: string;
  scheduledDate?: string;
  reason?: string;
}

export interface WorldCareer {
  version: 3;
  startYear: number;
  year: number;
  date: string;
  userClubId: string;
  /** clubes comandados por pessoas numa carreira compartilhada; ausente em carreiras antigas */
  humanClubIds?: string[];
  /** Presente somente quando a carreira foi criada para receber convidados. */
  multiplayer?: { inviteSent: boolean; started: boolean };
  /**
   * Dados privados de cada técnico. Os campos legados abaixo continuam existindo
   * para abrir carreiras antigas, mas nunca devem ser usados para identificar o
   * clube de um membro em uma carreira multiplayer.
   */
  managers?: Record<string, ClubManagerState>;
  budget: number;
  seed: number;
  rngCalls: number;
  comps: CompState[];
  fixtures: Fixture[];
  status: Record<string, SquadStatus>;
  /** elencos alterados (transferências, evolução, tática do usuário) */
  squads: Record<string, TeamData>;
  history: SeasonHistory[];
  trophies: { year: number; comp: string }[];
  news: { date: string; text: string }[];
  /** transferências registradas para o feed de mercado (IA-IA e do técnico humano) */
  transfers?: { date: string; playerId: string; playerName: string; position: Position; from: string; to: string; price: number; exchange?: string[] }[];
  listings?: Record<string, TransferListing>;
  notForSale?: string[];
  transferOffers?: TransferOffer[];
  transferOfferSequence?: number;
  listingNotices?: Record<string, string>;
  /** jogos do usuário em temporadas anteriores (sem o relatório completo) */
  archive?: (Fixture & { year: number; compName: string; phaseName: string })[];
  /** evolução: progresso fracionário de overall por jogador (soma até virar ±1) */
  progress?: Record<string, number>;
  /** forma recente por jogador (-2 a 2) */
  form?: Record<string, number>;
  /** minutos, jogos e soma das notas do mês corrente, por jogador */
  month?: Record<string, [number, number, number]>;
  /** overall de cada jogador do usuário no início da temporada (para mostrar a variação) */
  ovrBase?: Record<string, number>;
  /** projeções de potencial: teto individual e amostra usada na próxima revisão */
  potentialProfiles?: Record<string, { ceiling: number; months: number; minutes: number; games: number; ratingTotal: number }>;
  /** entrosamento por clube (50 a 95), calculado pela repetição da escalação */
  chem?: Record<string, number>;
  /** titulares do último jogo de cada clube */
  lastXI?: Record<string, string[]>;
  /** táticas salvas do usuário (Plano A, B, C…) */
  tacticSets?: { name: string; tactics: import("../types").Tactics; lineup: string[] }[];
  activeSet?: number;
  /** escalação e tática só do próximo jogo (pré-jogo); descartada depois da partida */
  matchPlan?: { fixtureId: string; tactics: import("../types").Tactics; lineup: string[] };
  /** versão do agendador (para corrigir calendários antigos) */
  scheduleVersion?: number;
  /** modo das partidas que o usuário não assiste */
  aiMode: "statistical" | "detailed";
}

export interface ClubManagerState {
  clubId: string;
  userId?: string;
  budget: number;
  tacticSets?: { name: string; tactics: import("../types").Tactics; lineup: string[] }[];
  activeSet?: number;
  matchPlan?: { fixtureId: string; tactics: import("../types").Tactics; lineup: string[] };
}

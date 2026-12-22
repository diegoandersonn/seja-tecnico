export type Position =
  | "GK"
  | "CB"
  | "LB"
  | "RB"
  | "CDM"
  | "CM"
  | "CAM"
  | "LM"
  | "RM"
  | "LW"
  | "RW"
  | "ST";

export type Line = "GK" | "DEF" | "MID" | "ATT";

export interface Attributes {
  pace: number;
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
  physical: number;
  goalkeeping: number;
  stamina: number;
  /** Atributos opcionais; quando ausentes são derivados dos principais (ver engine/attributes.ts). */
  heading?: number;
  longShots?: number;
  vision?: number;
  aggression?: number;
  leadership?: number;
  /** Pé fraco, de 1 a 5 */
  weakFoot?: number;
}

export type ExtraAttribute = "heading" | "longShots" | "vision" | "aggression" | "leadership" | "weakFoot";
export type AttributeKey = keyof Omit<Attributes, ExtraAttribute> | ExtraAttribute;

export interface Player {
  id: string;
  name: string;
  number: number;
  position: Position;
  age?: number;
  /** data de nascimento (AAAA-MM-DD): a idade avança no aniversário */
  birthDate?: string;
  /** teto de overall que o jogador pode atingir */
  potential?: number;
  /** ritmo de declínio na fase final da carreira (0,6 = dura muito; 1,4 = cai rápido) */
  durability?: number;
  photo?: string;
  attributes: Attributes;
}

export type Mentality = -2 | -1 | 0 | 1 | 2;
export type Width = "narrow" | "normal" | "wide";
export type PassingStyle = "short" | "mixed" | "direct";
export type DefensiveLine = "low" | "medium" | "high";

export interface Tactics {
  formation: string;
  /** -2 ultradefensivo … 2 ultraofensivo */
  mentality: Mentality;
  /** 1 a 5 */
  pressing: number;
  /** 1 a 5 */
  tempo: number;
  width: Width;
  passingStyle: PassingStyle;
  defensiveLine: DefensiveLine;
  /** Estilo de jogo, com bônus e custos próprios. */
  style?: PlayStyle;
  offsideTrap?: boolean;
  marking?: "zonal" | "man";
  /** função de cada vaga da escalação (índice da vaga → função) */
  roles?: Record<number, Role>;
  /** reservas relacionados, na ordem de preferência para entrar */
  bench?: string[];
  captain?: string;
  /** mudanças automáticas de postura conforme o placar */
  plan?: GamePlan;
}

export type Role =
  | "fullback-attack"
  | "fullback-defend"
  | "winger-wide"
  | "winger-inside"
  | "dm-destroyer"
  | "dm-builder"
  | "cm-playmaker"
  | "cm-runner"
  | "st-target"
  | "st-pace"
  | "cb-stopper"
  | "cb-builder";

export type RoleAction = "cross" | "shot" | "pass" | "keypass" | "defend" | "header" | "runner" | "dribble";

export interface GamePlan {
  losingFrom?: number;
  losingMentality?: Mentality;
  drawingFrom?: number;
  drawingMentality?: Mentality;
  winningFrom?: number;
  winningMentality?: Mentality;
}

export type PlayStyle = "balanced" | "tiki-taka" | "counter" | "long-ball" | "gegenpress";

export interface SetPieceTakers {
  penalty?: string;
  freeKick?: string;
  corner?: string;
}

export interface TeamData {
  id: string;
  name: string;
  shortName: string;
  colors: { primary: string; secondary: string };
  tactics: Tactics;
  /** ids dos 11 titulares, na ordem das posições da formação */
  lineup: string[];
  players: Player[];
  /** Entrosamento do elenco, 0 a 100 (padrão 70). */
  chemistry?: number;
  setPieces?: SetPieceTakers;
}

export type Weather = "clear" | "rain" | "heat" | "cold";

export interface Referee {
  name: string;
  /** 1 = deixa o jogo correr, 5 = muito rigoroso */
  strictness: number;
}

export interface MatchOptions {
  homeAdvantage?: boolean;
  weather?: Weather;
  heavyPitch?: boolean;
  referee?: Referee;
  /** Mata-mata: empate leva a prorrogação e pênaltis. */
  knockout?: boolean;
  /** Gols do confronto antes deste jogo (jogo de volta), na ótica do mandante deste jogo. */
  aggregate?: [number, number];
  /** Prorrogação antes dos pênaltis (padrão: true; jogo de volta de Libertadores/Copa do Brasil: false). */
  extraTime?: boolean;
  /** Energia inicial (0–100) por jogador, para cansaço acumulado entre jogos. */
  condition?: Record<string, number>;
  /** Lados controlados pelo usuário: sem substituições e ajustes automáticos. */
  manual?: Partial<Record<Side, boolean>>;
}

export type SimulationMode = "detailed" | "statistical";

export interface TeamStats {
  goals: number;
  xg: number;
  shots: number;
  shotsOnTarget: number;
  shotsBlocked: number;
  bigChances: number;
  possession: number;
  passes: number;
  passesCompleted: number;
  corners: number;
  fouls: number;
  yellowCards: number;
  redCards: number;
  offsides: number;
  tackles: number;
  interceptions: number;
  saves: number;
  dribbles: number;
}

export interface PlayerMatchReport {
  id: string;
  name: string;
  number: number;
  position: Position;
  naturalPosition: Position;
  overall: number;
  pace: number;
  started: boolean;
  minuteIn: number;
  minuteOut: number | null;
  energy: number;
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
  yellow: number;
  red: boolean;
  injured: boolean;
}

export type EventType =
  | "kickoff"
  | "halftime"
  | "fulltime"
  | "goal"
  | "penalty-miss"
  | "chance"
  | "yellow"
  | "red"
  | "sub"
  | "injury"
  | "tactic"
  | "extratime"
  | "shootout"
  | "referee";

export type Side = "home" | "away";

export interface MatchEvent {
  minute: number;
  type: EventType;
  side?: Side;
  text: string;
  xg?: number;
  score?: [number, number];
}

export interface TeamMatchReport {
  teamId: string;
  name: string;
  shortName: string;
  colors: { primary: string; secondary: string };
  tactics: Tactics;
  strength: TeamStrength;
  stats: TeamStats;
  players: PlayerMatchReport[];
}

export interface TeamStrength {
  overall: number;
  goalkeeping: number;
  defense: number;
  midfield: number;
  attack: number;
}

export type PlayType =
  | "kickoff"
  | "halftime"
  | "fulltime"
  | "pass"
  | "cross"
  | "through"
  | "dribble"
  | "counter"
  | "tackle"
  | "interception"
  | "clearance"
  | "foul"
  | "yellow"
  | "red"
  | "off"
  | "offside"
  | "corner"
  | "shot"
  | "sub"
  | "energy"
  | "shootout"
  | "ref";

/** Jogada gravada pelo motor lance a lance, usada pela animação 2D. */
export interface PlayAction {
  m: number;
  type: PlayType;
  side: Side;
  actor?: string;
  target?: string;
  /** Altura do lance no campo, do ponto de vista de quem executa (0 = próprio gol, 1 = gol adversário). */
  zone?: number;
  outcome?: "goal" | "saved" | "miss" | "blocked";
  kind?: string;
  xg?: number;
  score?: [number, number];
  /** Energia (0–100) de cada jogador em campo, gravada a cada minuto. */
  energies?: Record<string, number>;
}

export interface MatchResult {
  mode: SimulationMode;
  seed: number;
  home: TeamMatchReport;
  away: TeamMatchReport;
  events: MatchEvent[];
  xgTimeline: { minute: number; home: number; away: number }[];
  plays?: PlayAction[];
  options?: MatchOptions;
  extraTime?: boolean;
  penalties?: [number, number];
  /** Reservas ainda não utilizados (para a animação de partidas ao vivo). */
  benches?: Record<Side, { id: string; name: string; number: number; pace: number; position: Position }[]>;
  /** Vencedor (inclui prorrogação e pênaltis); null = empate. */
  winner?: Side | null;
}

export interface MatchSetup {
  team: TeamData;
  tactics: Tactics;
  lineup: string[];
}

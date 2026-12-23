import type { Attributes, Line, Player, Position, Role, RoleAction, TeamData, Tactics } from "./types";

export const FORMATIONS: Record<string, Position[]> = {
  "4-4-2": ["GK", "RB", "CB", "CB", "LB", "RM", "CM", "CM", "LM", "ST", "ST"],
  "4-3-3": ["GK", "RB", "CB", "CB", "LB", "CM", "CDM", "CM", "RW", "ST", "LW"],
  "4-2-3-1": ["GK", "RB", "CB", "CB", "LB", "CDM", "CDM", "RM", "CAM", "LM", "ST"],
  "4-1-2-1-2": ["GK", "RB", "CB", "CB", "LB", "CDM", "CM", "CM", "CAM", "ST", "ST"],
  "3-5-2": ["GK", "CB", "CB", "CB", "RM", "CM", "CDM", "CM", "LM", "ST", "ST"],
  "3-4-3": ["GK", "CB", "CB", "CB", "RM", "CM", "CM", "LM", "RW", "ST", "LW"],
  "5-3-2": ["GK", "RB", "CB", "CB", "CB", "LB", "CM", "CM", "CM", "ST", "ST"],
  "5-4-1": ["GK", "RB", "CB", "CB", "CB", "LB", "RM", "CM", "CM", "LM", "ST"],
  "3-4-2-1": ["GK", "CB", "CB", "CB", "RM", "CM", "CM", "LM", "CAM", "CAM", "ST"],
  "4-4-1-1": ["GK", "RB", "CB", "CB", "LB", "RM", "CM", "CM", "LM", "CAM", "ST"],
  "4-3-2-1": ["GK", "RB", "CB", "CB", "LB", "CM", "CDM", "CM", "CAM", "CAM", "ST"],
  "4-2-2-2": ["GK", "RB", "CB", "CB", "LB", "CDM", "CDM", "CAM", "CAM", "ST", "ST"],
  // variações (mesma base numérica, funções diferentes no meio)
  "4-3-3 ofensivo": ["GK", "RB", "CB", "CB", "LB", "CM", "CAM", "CM", "RW", "ST", "LW"],
  "4-3-3 defensivo": ["GK", "RB", "CB", "CB", "LB", "CDM", "CM", "CDM", "RW", "ST", "LW"],
  "4-3-3 falso 9": ["GK", "RB", "CB", "CB", "LB", "CM", "CDM", "CM", "RW", "CAM", "LW"],
  "4-4-2 defensivo": ["GK", "RB", "CB", "CB", "LB", "RM", "CDM", "CDM", "LM", "ST", "ST"],
  "4-2-3-1 aberto": ["GK", "RB", "CB", "CB", "LB", "CDM", "CDM", "RW", "CAM", "LW", "ST"],
  "4-2-3-1 ofensivo": ["GK", "RB", "CB", "CB", "LB", "CDM", "CM", "RM", "CAM", "LM", "ST"],
  "4-1-4-1": ["GK", "RB", "CB", "CB", "LB", "CDM", "RM", "CM", "CM", "LM", "ST"],
  "4-5-1": ["GK", "RB", "CB", "CB", "LB", "RM", "CM", "CAM", "CM", "LM", "ST"],
  "3-5-2 ofensivo": ["GK", "CB", "CB", "CB", "RM", "CM", "CAM", "CM", "LM", "ST", "ST"],
  "5-2-1-2": ["GK", "RB", "CB", "CB", "CB", "LB", "CM", "CM", "CAM", "ST", "ST"],
  "5-2-3": ["GK", "RB", "CB", "CB", "CB", "LB", "CM", "CM", "RW", "ST", "LW"],
};

/** Descrição curta de cada formação (variações explicam a diferença para a base). */
export const FORMATION_HINT: Record<string, string> = {
  "4-3-3": "1 volante e 2 meias centrais",
  "4-3-3 ofensivo": "1 meia atacante e 2 meio-campistas",
  "4-3-3 defensivo": "2 volantes e 1 meio-campista",
  "4-3-3 falso 9": "meia atacante no lugar do centroavante",
  "4-4-2": "2 meias centrais e 2 pontas de meio",
  "4-4-2 defensivo": "2 volantes no meio",
  "4-1-2-1-2": "losango: volante, 2 meias e meia atacante",
  "4-2-3-1": "2 volantes, meias abertos e meia atacante",
  "4-2-3-1 aberto": "pontas no lugar dos meias abertos",
  "4-2-3-1 ofensivo": "1 volante e 1 meio-campista atrás da linha de 3",
  "3-5-2": "1 volante e 2 meias centrais",
  "3-5-2 ofensivo": "meia atacante no lugar do volante",
};

export const LINE_OF: Record<Position, Line> = {
  GK: "GK",
  CB: "DEF",
  LB: "DEF",
  RB: "DEF",
  CDM: "MID",
  CM: "MID",
  CAM: "MID",
  LM: "MID",
  RM: "MID",
  LW: "ATT",
  RW: "ATT",
  ST: "ATT",
};

export const POSITION_LABEL: Record<Position, string> = {
  GK: "GOL",
  CB: "ZAG",
  LB: "LE",
  RB: "LD",
  CDM: "VOL",
  CM: "MC",
  CAM: "MEI",
  LM: "ME",
  RM: "MD",
  LW: "PE",
  RW: "PD",
  ST: "ATA",
};

const WEIGHTS: Record<Position, Partial<Attributes>> = {
  GK: { goalkeeping: 0.88, passing: 0.07, physical: 0.05 },
  CB: { defending: 0.5, physical: 0.28, pace: 0.12, passing: 0.1 },
  LB: { defending: 0.34, pace: 0.26, passing: 0.18, physical: 0.1, dribbling: 0.12 },
  RB: { defending: 0.34, pace: 0.26, passing: 0.18, physical: 0.1, dribbling: 0.12 },
  CDM: { defending: 0.36, passing: 0.3, physical: 0.24, dribbling: 0.1 },
  CM: { passing: 0.4, dribbling: 0.2, defending: 0.14, physical: 0.14, shooting: 0.12 },
  CAM: { passing: 0.36, dribbling: 0.3, shooting: 0.24, pace: 0.1 },
  LM: { pace: 0.28, passing: 0.3, dribbling: 0.3, shooting: 0.12 },
  RM: { pace: 0.28, passing: 0.3, dribbling: 0.3, shooting: 0.12 },
  LW: { pace: 0.3, dribbling: 0.34, shooting: 0.22, passing: 0.14 },
  RW: { pace: 0.3, dribbling: 0.34, shooting: 0.22, passing: 0.14 },
  ST: { shooting: 0.5, pace: 0.2, dribbling: 0.15, physical: 0.15 },
};

const SIMILAR: Partial<Record<Position, Position[]>> = {
  CB: ["CDM"],
  LB: ["RB", "LM"],
  RB: ["LB", "RM"],
  CDM: ["CM", "CB"],
  CM: ["CDM", "CAM"],
  CAM: ["CM", "ST"],
  LM: ["LW", "LB", "RM"],
  RM: ["RW", "RB", "LM"],
  LW: ["LM", "RW", "ST"],
  RW: ["RM", "LW", "ST"],
  ST: ["CAM", "LW", "RW"],
};

/** Penalidade por jogar fora da posição de origem. */
export function familiarity(natural: Position, slot: Position): number {
  if (natural === slot) return 1;
  if (natural === "GK" || slot === "GK") return natural === "GK" ? 0.3 : 0.2;
  if (SIMILAR[natural]?.includes(slot)) return 0.93;
  if (LINE_OF[natural] === LINE_OF[slot]) return 0.85;
  return 0.7;
}

export function rawOverall(attrs: Attributes, pos: Position): number {
  const w = WEIGHTS[pos];
  let sum = 0;
  for (const [k, v] of Object.entries(w)) sum += (attrs[k as keyof Attributes] ?? 0) * (v as number);
  return sum;
}

/** Overall exibido na posição: reflete os atributos relevantes para ela e a penalidade por improviso. */
export function overallAt(player: Player, slot: Position = player.position): number {
  return Math.round(rawOverall(player.attributes, slot) * familiarity(player.position, slot));
}

export function overall(player: Player): number {
  return overallAt(player, player.position);
}

/** Escolhe o melhor 11 para a formação (guloso por posição mais restrita primeiro). */
export function autoLineup(team: TeamData, formation: string, exclude: string[] = []): string[] {
  const slots = FORMATIONS[formation] ?? FORMATIONS["4-4-2"];
  const order = slots
    .map((pos, idx) => ({ pos, idx }))
    .sort((a, b) => (a.pos === "GK" ? -1 : b.pos === "GK" ? 1 : 0));
  const used = new Set(exclude);
  const lineup: string[] = new Array(slots.length).fill("");
  for (const { pos, idx } of order) {
    let best: Player | undefined;
    let bestScore = -1;
    for (const p of team.players) {
      if (used.has(p.id)) continue;
      const s = overallAt(p, pos);
      if (s > bestScore) {
        bestScore = s;
        best = p;
      }
    }
    if (best) {
      lineup[idx] = best.id;
      used.add(best.id);
    }
  }
  return lineup;
}

export function isValidLineup(team: TeamData, tactics: Tactics, lineup: string[]): boolean {
  const slots = FORMATIONS[tactics.formation];
  if (!slots || lineup.length !== slots.length) return false;
  const ids = new Set(team.players.map((p) => p.id));
  return new Set(lineup).size === lineup.length && lineup.every((id) => ids.has(id));
}

export function teamOverall(team: TeamData, tactics: Tactics, lineup: string[]): number {
  const slots = FORMATIONS[tactics.formation];
  const byId = new Map(team.players.map((p) => [p.id, p]));
  let sum = 0;
  lineup.forEach((id, i) => {
    const p = byId.get(id);
    if (p) sum += overallAt(p, slots[i]);
  });
  return Math.round(sum / slots.length);
}

export const MENTALITY_LABEL: Record<number, string> = {
  [-2]: "Ultradefensiva",
  [-1]: "Defensiva",
  0: "Equilibrada",
  1: "Ofensiva",
  2: "Ultraofensiva",
};

/** Efeito de cada função: multiplica a chance de o jogador participar de cada tipo de lance. */
export const ROLE_EFFECTS: Record<Role, Partial<Record<RoleAction, number>>> = {
  "fullback-attack": { cross: 1.7, pass: 1.1, defend: 0.8 },
  "fullback-defend": { cross: 0.5, defend: 1.35 },
  "winger-wide": { cross: 1.6, shot: 0.8 },
  "winger-inside": { cross: 0.5, shot: 1.5, dribble: 1.4 },
  "dm-destroyer": { defend: 1.45, pass: 0.85 },
  "dm-builder": { pass: 1.35, keypass: 1.3, defend: 0.9 },
  "cm-playmaker": { keypass: 1.6, pass: 1.2, shot: 0.8 },
  "cm-runner": { shot: 1.6, runner: 1.4, dribble: 1.2 },
  "st-target": { header: 1.7, runner: 0.8 },
  "st-pace": { runner: 1.7, header: 0.7 },
  "cb-stopper": { defend: 1.25, pass: 0.85 },
  "cb-builder": { pass: 1.4, defend: 0.95 },
};

export const ROLE_INFO: Record<Role, { label: string; desc: string }> = {
  "fullback-attack": { label: "Apoiador", desc: "Sobe muito e cruza; deixa espaço atrás" },
  "fullback-defend": { label: "Defensivo", desc: "Guarda a posição; cruza pouco" },
  "winger-wide": { label: "Ponta aberto", desc: "Vai à linha de fundo e cruza" },
  "winger-inside": { label: "Ponta invertido", desc: "Corta para dentro para driblar e finalizar" },
  "dm-destroyer": { label: "Destruidor", desc: "Prioriza desarmes e proteção da zaga" },
  "dm-builder": { label: "Construtor", desc: "Sai jogando e faz o passe de ruptura" },
  "cm-playmaker": { label: "Armador", desc: "Cria as chances; finaliza menos" },
  "cm-runner": { label: "Infiltrador", desc: "Chega na área para finalizar" },
  "st-target": { label: "Pivô", desc: "Referência no jogo aéreo e de costas" },
  "st-pace": { label: "Velocista", desc: "Ataca a profundidade nas enfiadas" },
  "cb-stopper": { label: "Combativo", desc: "Antecipa e desarma; passe simples" },
  "cb-builder": { label: "Construtor", desc: "Inicia a jogada com passes" },
};

/** Funções disponíveis em cada posição de vaga. */
export function rolesFor(pos: Position): Role[] {
  if (pos === "LB" || pos === "RB") return ["fullback-attack", "fullback-defend"];
  if (pos === "LM" || pos === "RM") return ["fullback-attack", "winger-wide", "winger-inside"];
  if (pos === "LW" || pos === "RW") return ["winger-wide", "winger-inside"];
  if (pos === "CDM") return ["dm-destroyer", "dm-builder"];
  if (pos === "CM" || pos === "CAM") return ["cm-playmaker", "cm-runner"];
  if (pos === "ST") return ["st-target", "st-pace"];
  if (pos === "CB") return ["cb-stopper", "cb-builder"];
  return [];
}

import { FORMATIONS, rolesFor, type Player, type Role, type SetPieceTakers, type Tactics, type TeamData } from "@seja/engine";

/** Erro de regra do jogo: vira resposta 400 com a mensagem para o usuário. */
export class GameError extends Error {}

const int = (v: unknown, min: number, max: number, name: string) => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw new GameError(`${name} inválido`);
  return v;
};
const oneOf = <T extends string>(v: unknown, list: readonly T[], name: string): T => {
  if (!list.includes(v as T)) throw new GameError(`${name} inválido`);
  return v as T;
};

/**
 * Confere uma tática e escalação enviadas pelo site contra o elenco real do clube.
 * Tudo que não for reconhecido é descartado: o servidor nunca confia no que o navegador manda.
 */
export function sanitizeTeamChoice(team: TeamData, tactics: Tactics, lineup: string[]): { tactics: Tactics; lineup: string[] } {
  const ids = new Set(team.players.map((p: Player) => p.id));
  const slots = FORMATIONS[tactics?.formation];
  if (!slots) throw new GameError("Formação inválida");
  if (!Array.isArray(lineup) || lineup.length !== slots.length) throw new GameError("A escalação precisa ter 11 jogadores");
  if (new Set(lineup).size !== lineup.length || !lineup.every((id) => ids.has(id))) throw new GameError("Escalação com jogador repetido ou que não é do elenco");

  const roles: Record<number, Role> = {};
  for (const [k, r] of Object.entries(tactics.roles ?? {})) {
    const i = Number(k);
    if (!r || !Number.isInteger(i) || i < 0 || i >= slots.length) continue;
    if (rolesFor(slots[i]).includes(r as Role)) roles[i] = r as Role;
  }
  const bench = (Array.isArray(tactics.bench) ? tactics.bench : []).filter((id, i, a) => ids.has(id) && !lineup.includes(id) && a.indexOf(id) === i).slice(0, 12);
  const mentality = (m: unknown) => int(m, -2, 2, "Mentalidade") as Tactics["mentality"];
  const minute = (m: unknown) => (m === undefined ? undefined : int(m, 1, 120, "Minuto do plano de jogo"));
  const plan = tactics.plan
    ? {
        losingFrom: minute(tactics.plan.losingFrom),
        losingMentality: tactics.plan.losingMentality === undefined ? undefined : mentality(tactics.plan.losingMentality),
        drawingFrom: minute(tactics.plan.drawingFrom),
        drawingMentality: tactics.plan.drawingMentality === undefined ? undefined : mentality(tactics.plan.drawingMentality),
        winningFrom: minute(tactics.plan.winningFrom),
        winningMentality: tactics.plan.winningMentality === undefined ? undefined : mentality(tactics.plan.winningMentality),
      }
    : undefined;

  return {
    lineup: [...lineup],
    tactics: {
      formation: tactics.formation,
      mentality: mentality(tactics.mentality),
      pressing: int(tactics.pressing, 1, 5, "Pressão"),
      tempo: int(tactics.tempo, 1, 5, "Ritmo"),
      width: oneOf(tactics.width, ["narrow", "normal", "wide"] as const, "Amplitude"),
      passingStyle: oneOf(tactics.passingStyle, ["short", "mixed", "direct"] as const, "Passe"),
      defensiveLine: oneOf(tactics.defensiveLine, ["low", "medium", "high"] as const, "Linha defensiva"),
      style: tactics.style === undefined ? undefined : oneOf(tactics.style, ["balanced", "tiki-taka", "counter", "long-ball", "gegenpress"] as const, "Estilo"),
      offsideTrap: !!tactics.offsideTrap,
      marking: tactics.marking === undefined ? undefined : oneOf(tactics.marking, ["zonal", "man"] as const, "Marcação"),
      roles,
      bench,
      captain: tactics.captain && ids.has(tactics.captain) ? tactics.captain : undefined,
      plan,
    },
  };
}

export function sanitizeSetPieces(team: TeamData, sp: SetPieceTakers | undefined): SetPieceTakers | undefined {
  if (!sp) return undefined;
  const ids = new Set(team.players.map((p) => p.id));
  const pick = (id?: string) => (id && ids.has(id) ? id : undefined);
  return { penalty: pick(sp.penalty), freeKick: pick(sp.freeKick), corner: pick(sp.corner) };
}

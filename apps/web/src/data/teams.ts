import type { Tactics, TeamData } from "@seja/engine/types";
import { FORMATIONS, autoLineup, isValidLineup } from "@seja/engine/ratings";

/** Ids de times que saíram do app (fictícios e históricos), para limpar dados salvos antigos. */
export const REMOVED_TEAM_IDS = [
  "atletico-serrano", "porto-real", "ec-litoral", "uniao-paulistana", "gremio-vale-verde", "se-planalto",
  "real-madrid-2017", "tottenham-2019", "sao-paulo-2005", "santos-2011", "barcelona-2011", "milan-2005", "flamengo-2019", "manchester-united-2008", "corinthians-2012",
];

const DEFAULT_TACTICS: Tactics = {
  formation: "4-4-2",
  mentality: 0,
  pressing: 3,
  tempo: 3,
  width: "normal",
  passingStyle: "mixed",
  defensiveLine: "medium",
};

/** Valida um time importado e corrige a escalação quando necessário. */
export function parseTeam(raw: unknown): TeamData {
  const t = raw as Partial<TeamData> & Pick<TeamData, "id" | "name" | "players">;
  const errors: string[] = [];
  if (!t || typeof t !== "object") throw new Error("JSON inválido");
  if (!t.id || !t.name) errors.push("id e name são obrigatórios");
  if (!Array.isArray(t.players) || t.players.length < 11) errors.push("o elenco precisa de pelo menos 11 jogadores");
  if (!t.players?.some((p) => p.position === "GK")) errors.push("o elenco precisa de um goleiro (GK)");
  for (const p of t.players ?? []) {
    if (!p.id || !p.name || !p.position || !p.attributes) errors.push(`jogador inválido: ${JSON.stringify(p).slice(0, 60)}`);
  }
  if (errors.length) throw new Error(errors.join("; "));

  const team: TeamData = {
    ...t,
    shortName: t.shortName ?? t.name.slice(0, 3).toUpperCase(),
    colors: t.colors ?? { primary: "#334155", secondary: "#f8fafc" },
    lineup: t.lineup ?? [],
    tactics: {
      ...DEFAULT_TACTICS,
      ...t.tactics,
    },
  };
  if (!FORMATIONS[team.tactics.formation]) team.tactics.formation = "4-4-2";
  if (!isValidLineup(team, team.tactics, team.lineup ?? [])) team.lineup = autoLineup(team, team.tactics.formation);
  return team;
}

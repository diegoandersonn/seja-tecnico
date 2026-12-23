export type LeagueZone = "qualify" | "preLibertadores" | "sula" | "relegate" | "";

/**
 * Faixas do Brasileirão Série A: 1º–5º vai direto à fase de grupos da Libertadores,
 * 6º–7º entra pela fase preliminar, 8º–13º vai à Sul-Americana e os 4 últimos (Z4) caem pra Série B.
 */
export function leagueZone(pos: number, total: number): LeagueZone {
  if (pos <= 5) return "qualify";
  if (pos <= 7) return "preLibertadores";
  if (pos <= 13) return "sula";
  if (pos > total - 4) return "relegate";
  return "";
}

/** Legenda das faixas da Série A, exibida junto da tabela completa. */
export const BRASILEIRAO_A_ZONES: { zone: LeagueZone; label: string; dot: string }[] = [
  { zone: "qualify", label: "Libertadores", dot: "var(--info)" },
  { zone: "preLibertadores", label: "Pré-Libertadores", dot: "var(--pre)" },
  { zone: "sula", label: "Sul-Americana", dot: "var(--warn)" },
  { zone: "relegate", label: "Rebaixamento", dot: "var(--danger)" },
];

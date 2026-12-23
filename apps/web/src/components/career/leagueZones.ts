export type LeagueZone = "qualify" | "preLibertadores" | "sula" | "relegate" | "playoff" | "";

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

/** Faixas da fase de liga da Champions: 1º–8º avança direto às oitavas, 9º–24º vai à repescagem. */
export function championsLeagueZone(pos: number): LeagueZone {
  if (pos <= 8) return "qualify";
  if (pos <= 24) return "playoff";
  return "";
}

/** Legenda das faixas da fase de liga da Champions, exibida junto da tabela completa. */
export const CHAMPIONS_LEAGUE_ZONES: { zone: LeagueZone; label: string; dot: string }[] = [
  { zone: "qualify", label: "Oitavas direto", dot: "var(--info)" },
  { zone: "playoff", label: "Repescagem", dot: "var(--warn)" },
];

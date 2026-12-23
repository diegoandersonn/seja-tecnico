import type { WorldData } from "@seja/engine/world/clubs";
import raw from "../dist/world.json";

/** Clubes, elencos e temporadas reais (gerado por `npm run build-world -w @seja/data`). */
export const WORLD = raw as unknown as WorldData;

/** Clubes de uma liga nacional (brasileirao-a/b/c) de uma temporada, na ordem alfabética. */
export function leagueClubs(year: number, compId: string): string[] {
  const comp = WORLD.seasons[year]?.competitions.find((c) => c.id === compId);
  const phase = comp?.phases[0];
  const ids = phase && phase.type === "league" ? phase.clubs.filter((x): x is string => typeof x === "string") : [];
  return ids.sort((a, b) => WORLD.clubs[a].name.localeCompare(WORLD.clubs[b].name));
}

/** Clubes da Série A de uma temporada, na ordem alfabética. */
export function serieAClubs(year: number): string[] {
  return leagueClubs(year, "brasileirao-a");
}

/** Todos os clubes das Séries A, B e C de uma temporada (união, sem repetir). */
export function brazilianLeagueClubs(year: number): string[] {
  return [...new Set(["brasileirao-a", "brasileirao-b", "brasileirao-c"].flatMap((id) => leagueClubs(year, id)))];
}

/** Clubes disponíveis para comandar em uma carreira. */
export function playableLeagueClubs(year: number): string[] {
  return [...new Set(["brasileirao-a", "brasileirao-b", "brasileirao-c", "premier-league", "laliga", "liga-portugal"].flatMap((id) => leagueClubs(year, id)))];
}

/** Competições em que o clube está inscrito (direto ou por vaga já definida). */
export function competitionsOf(year: number, clubId: string): { id: string; short: string }[] {
  const season = WORLD.seasons[year];
  if (!season) return [];
  return season.competitions
    .filter((c) => JSON.stringify(c.phases).includes(`"${clubId}"`))
    .map((c) => ({ id: c.id, short: c.short }));
}

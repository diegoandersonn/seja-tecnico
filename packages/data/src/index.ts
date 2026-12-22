import type { WorldData } from "@seja/engine/world/clubs";
import raw from "../dist/world.json";

/** Clubes, elencos e temporadas reais (gerado por `npm run build-world -w @seja/data`). */
export const WORLD = raw as unknown as WorldData;

/** Clubes da Série A de uma temporada, na ordem alfabética. */
export function serieAClubs(year: number): string[] {
  const comp = WORLD.seasons[year]?.competitions.find((c) => c.id === "brasileirao-a");
  const phase = comp?.phases[0];
  const ids = phase && phase.type === "league" ? phase.clubs.filter((x): x is string => typeof x === "string") : [];
  return ids.sort((a, b) => WORLD.clubs[a].name.localeCompare(WORLD.clubs[b].name));
}

/** Competições em que o clube está inscrito (direto ou por vaga já definida). */
export function competitionsOf(year: number, clubId: string): string[] {
  const season = WORLD.seasons[year];
  if (!season) return [];
  return season.competitions
    .filter((c) => JSON.stringify(c.phases).includes(`"${clubId}"`))
    .map((c) => c.short);
}

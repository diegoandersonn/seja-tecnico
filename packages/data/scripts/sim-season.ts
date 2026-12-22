// Simula temporadas inteiras da carreira sem interface, para validar o calendário e as competições.
// Uso: npx tsx scripts/sim-season.ts [ano] [clube] [temporadas]
import { readFileSync } from "node:fs";
import type { WorldData } from "@seja/engine/world/clubs";
import { advance, createWorldCareer, endSeason, simulateUserFixture } from "@seja/engine/world/career";
import { sortRows } from "@seja/engine/world/competition";

const world: WorldData = JSON.parse(readFileSync("dist/world.json", "utf8"));
const year = Number(process.argv[2] ?? 2026);
const club = process.argv[3] ?? "flamengo";
const seasons = Number(process.argv[4] ?? 1);
const c = createWorldCareer(world, year, club, 123);
const t0 = Date.now();
for (let s = 0; s < seasons; s++) {
  let userGames = 0;
  for (let i = 0; i < 2000; i++) {
    const r = advance(world, c);
    if (r.userFixture) {
      simulateUserFixture(world, c, r.userFixture, "statistical");
      userGames++;
      continue;
    }
    if (r.seasonOver) break;
  }
  console.log(`\n== ${c.year} (${userGames} jogos do usuário, ${c.fixtures.length} no total, data ${c.date})`);
  for (const comp of c.comps) {
    const name = (id?: string) => (id ? world.clubs[id]?.name ?? id : "-");
    const last = comp.phases[comp.phases.length - 1];
    console.log(`${comp.def.short.padEnd(16)} ${comp.done ? "✓" : "…"} campeão: ${name(comp.champion)} | vice: ${name(comp.runnerUp)} | fase ${comp.phase + 1}/${comp.phases.length}${last.table ? "" : ""}`);
  }
  const league = c.comps.find((x) => x.id === "brasileirao-a");
  if (league) console.log(sortRows(league.phases[0].table ?? []).slice(0, 20).map((r, i) => `${i + 1}. ${world.clubs[r.id]?.shortName} ${r.pts}`).join("  "));
  console.log("orçamento", c.budget, "| troféus", c.trophies.map((t) => `${t.comp} ${t.year}`).join(", "));
  if (s < seasons - 1) endSeason(world, c, world.seasons[year]);
}
console.log(`\n${((Date.now() - t0) / 1000).toFixed(1)}s, tamanho do estado: ${(JSON.stringify(c).length / 1024).toFixed(0)} KB`);

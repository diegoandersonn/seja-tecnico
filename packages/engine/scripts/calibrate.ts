// Roda muitas partidas e imprime médias para conferir o realismo do motor.
// Uso: npm run calibrate
import { simulateMatch } from "../src/index";
import { simulateLeague } from "../src/league";
import type { MatchSetup, SimulationMode, TeamData } from "../src/types";
import { readFileSync, readdirSync } from "node:fs";

const dir = "tests/fixtures/teams";
const teams: TeamData[] = readdirSync(dir).map((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8")));
const setups: MatchSetup[] = teams.map((t) => ({ team: t, tactics: t.tactics, lineup: t.lineup }));

for (const mode of ["detailed", "statistical"] as SimulationMode[]) {
  const N = 600;
  const acc = { goals: 0, shots: 0, onT: 0, xg: 0, passes: 0, acc: 0, corners: 0, fouls: 0, yellow: 0, red: 0, homeW: 0, draw: 0, subs: 0 };
  for (let i = 0; i < N; i++) {
    const h = setups[i % setups.length];
    const a = setups[(i + 1 + (i % 5)) % setups.length];
    if (h === a) continue;
    const r = simulateMatch(h, a, mode, i + 1);
    for (const s of [r.home.stats, r.away.stats]) {
      acc.goals += s.goals / 2;
      acc.shots += s.shots / 2;
      acc.onT += s.shotsOnTarget / 2;
      acc.xg += s.xg / 2;
      acc.passes += s.passes / 2;
      acc.acc += s.passesCompleted / Math.max(1, s.passes) / 2;
      acc.corners += s.corners / 2;
      acc.fouls += s.fouls / 2;
      acc.yellow += s.yellowCards / 2;
      acc.red += s.redCards / 2;
    }
    acc.subs += r.events.filter((e) => e.type === "sub").length / 2;
    if (r.home.stats.goals > r.away.stats.goals) acc.homeW++;
    else if (r.home.stats.goals === r.away.stats.goals) acc.draw++;
  }
  console.log(`\n== ${mode} (médias por time, ${N} jogos) ==`);
  for (const [k, v] of Object.entries(acc)) {
    const val = k === "homeW" || k === "draw" ? `${((v / N) * 100).toFixed(1)}%` : (v / N).toFixed(2);
    console.log(`${k.padEnd(8)} ${val}`);
  }
  const league = simulateLeague(setups, mode, 7, true);
  console.log("Tabela:", league.table.map((r) => `${r.shortName} ${r.points}`).join(" | "));
}

import { describe, expect, it } from "vitest";
import { simulateMatch } from "@seja/engine";
import { WORLD } from "@seja/data";
import { PitchSim } from "@/components/pitchSim";

const setup = (id: string) => ({ team: WORLD.squads[id], tactics: WORLD.squads[id].tactics, lineup: WORLD.squads[id].lineup });
const setups = [setup("flamengo"), setup("palmeiras")];

describe("animação", () => {
  it("placar da animação bate com o resultado", () => {
    for (const s of [1, 2, 3]) {
      const r = simulateMatch(setups[0], setups[1], "detailed", s, { knockout: true });
      const sim = new PitchSim(r);
      let guard = 0;
      while (!sim.done && guard++ < 600000) sim.step(0.05);
      expect(sim.score).toEqual([r.home.stats.goals, r.away.stats.goals]);
      if (r.penalties) expect(sim.pens).toEqual(r.penalties);
    }
  });
});


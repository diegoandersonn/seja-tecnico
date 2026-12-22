import { DetailedMatch, simulateDetailed } from "./detailed";
import { simulateStatistical } from "./statistical";
import type { MatchOptions, MatchResult, MatchSetup, SimulationMode } from "./types";

/** `options` também aceita um booleano (fator casa), por compatibilidade. */
export function simulateMatch(
  home: MatchSetup,
  away: MatchSetup,
  mode: SimulationMode,
  seed: number,
  options: MatchOptions | boolean = {},
): MatchResult {
  const opts: MatchOptions = typeof options === "boolean" ? { homeAdvantage: options } : options;
  return mode === "detailed" ? simulateDetailed(home, away, seed, opts) : simulateStatistical(home, away, seed, opts);
}

export { DetailedMatch };
export * from "./types";
export * from "./ratings";
export { attrValue, EXTRA_LABEL } from "./attributes";
export { randomSeed } from "./rng";

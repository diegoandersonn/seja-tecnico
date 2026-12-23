import { clamp, createRng, normal, poisson, randInt, weightedPick, type Rng } from "./rng";
import { LINE_OF, overallAt } from "./ratings";
import { buildReport, computeStrength, createTeamState, energyFactor, fatiguePerMinute, MAX_SUBS, onPitch, subOptions, type PlayerState, type TeamState } from "./state";
import type { MatchEvent, MatchOptions, MatchResult, MatchSetup, Position, Side, TeamStrength } from "./types";

const BASE_GOALS = 1.12;

/** Gols esperados (Poisson) a partir da relação ataque x defesa e dos ajustes táticos. */
function expectedGoals(att: TeamState, def: TeamState, as: TeamStrength, ds: TeamStrength, home: boolean): number {
  const ta = att.tactics;
  const td = def.tactics;
  const attack = (0.65 * as.attack + 0.35 * as.midfield) * (1 + ta.mentality * 0.06);
  const defense = (0.6 * ds.defense + 0.25 * ds.midfield + 0.15 * ds.goalkeeping) * (1 - td.mentality * 0.05);
  let lambda = BASE_GOALS * (attack / defense) ** 3.2;
  if (td.defensiveLine === "high") lambda *= 1 + Math.max(0, as.attack - 70) / 150;
  if (td.defensiveLine === "low") lambda *= 0.92;
  if (ta.passingStyle === "direct" && td.defensiveLine === "high") lambda *= 1.06;
  if (ta.tempo >= 4) lambda *= 1 + (ta.tempo - 3) * 0.03;
  if (td.pressing >= 4 && ta.passingStyle === "short") lambda *= 0.97;
  if (home) lambda *= 1.12;
  return clamp(lambda, 0.15, 4.5);
}

function pickScorer(rng: Rng, t: TeamState): PlayerState {
  const w: Record<string, number> = { GK: 0, DEF: 0.25, MID: 1, ATT: 3 };
  return weightedPick(rng, onPitch(t), (p) => w[LINE_OF[p.slot]] * (p.player.attributes.shooting / 70) ** 3);
}

function pickAssister(rng: Rng, t: TeamState, scorer: PlayerState): PlayerState {
  const w: Record<string, number> = { GK: 0.05, DEF: 0.6, MID: 2, ATT: 1.4 };
  return weightedPick(rng, onPitch(t).filter((p) => p !== scorer), (p) => w[LINE_OF[p.slot]] * (p.player.attributes.passing / 70) ** 3);
}

interface SubEvent {
  minute: number;
  side: Side;
  out: PlayerState;
  in: PlayerState;
  reason: "lesão" | "cansaço";
}

/** Melhor reserva disponível para a vaga `slot`, descontando quem já entrou numa troca planejada. */
function bestReplacement(t: TeamState, slot: Position, planned: SubEvent[]): PlayerState | undefined {
  const options = subOptions(t).filter((b) => (slot === "GK") === (b.player.position === "GK") && !planned.some((s) => s.in === b));
  if (!options.length) return undefined;
  return options.reduce((a, b) => (overallAt(b.player, slot) * energyFactor(b.energy) > overallAt(a.player, slot) * energyFactor(a.energy) ? b : a));
}

interface ShotSummary {
  goals: number;
  xg: number;
  shots: number;
  shotsOnTarget: number;
  shotsBlocked: number;
  bigChances: number;
}

/**
 * Gera as finalizações que sustentam o placar. No modo estatístico, xG, chutes
 * e gols precisam nascer da mesma sequência para que o relatório seja coerente.
 */
function simulateShots(rng: Rng, lambda: number): ShotSummary {
  const xg = Math.max(0.05, lambda * (0.85 + rng() * 0.3));
  const shots = Math.max(1, Math.round(xg / 0.11 + normal(rng, 0, 2)));
  const weights = Array.from({ length: shots }, () => (rng() < 0.17 ? 2.6 + rng() * 1.6 : 0.35 + rng() * 0.8));
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
  let goals = 0;
  let shotsOnTarget = 0;
  let shotsBlocked = 0;
  let bigChances = 0;

  for (const weight of weights) {
    const shotXg = (xg * weight) / weightTotal;
    if (shotXg >= 0.2) bigChances++;
    const blocked = rng() < 0.18;
    if (blocked) {
      shotsBlocked++;
      continue;
    }

    // O xG representa a probabilidade total de gol, incluindo os chutes bloqueados.
    if (rng() < Math.min(0.95, shotXg / 0.82)) {
      goals++;
      shotsOnTarget++;
    } else if (rng() < 0.35) {
      shotsOnTarget++;
    }
  }

  return { goals, xg, shots, shotsOnTarget, shotsBlocked, bigChances };
}

/**
 * Decide as trocas do time (sem simular minuto a minuto): lesão com a mesma taxa do modo lance a lance,
 * e saída dos jogadores de linha com menos fôlego perto do fim do jogo, se houver reserva à altura.
 */
function planSubstitutions(rng: Rng, t: TeamState): SubEvent[] {
  const subs: SubEvent[] = [];

  if (rng() < 0.1) {
    const hurt = weightedPick(rng, onPitch(t), () => 1);
    hurt.injured = true;
    const repl = bestReplacement(t, hurt.slot, subs);
    if (repl) subs.push({ minute: randInt(rng, 5, 88), side: t.side, out: hurt, in: repl, reason: "lesão" });
    // sem reserva à altura: o time segue com um a menos, como no modo lance a lance
  }

  const tiredness = (p: PlayerState) => 1 - p.player.attributes.stamina / 100;
  const candidates = onPitch(t)
    .filter((p) => p.slot !== "GK" && !subs.some((s) => s.out === p) && tiredness(p) >= 0.18)
    .sort((a, b) => tiredness(b) - tiredness(a));
  const windows = [randInt(rng, 58, 66), randInt(rng, 69, 77), randInt(rng, 80, 88)];
  for (let i = 0; i < candidates.length && subs.length < MAX_SUBS && i < windows.length; i++) {
    const repl = bestReplacement(t, candidates[i].slot, subs);
    if (!repl) continue;
    subs.push({ minute: windows[i], side: t.side, out: candidates[i], in: repl, reason: "cansaço" });
  }

  return subs.sort((a, b) => a.minute - b.minute);
}

function applySub(s: SubEvent) {
  s.out.onPitch = false;
  s.out.minuteOut = Math.floor(s.minute);
  s.in.onPitch = true;
  s.in.slot = s.out.slot;
  s.in.minuteIn = Math.floor(s.minute);
}

export function simulateStatistical(homeSetup: MatchSetup, awaySetup: MatchSetup, seed: number, options: MatchOptions = {}): MatchResult {
  const homeAdvantage = options.homeAdvantage ?? true;
  const rng = createRng(seed);
  const home = createTeamState("home", homeSetup, options.condition);
  const away = createTeamState("away", awaySetup, options.condition);
  const hs = computeStrength(home);
  const as = computeStrength(away);
  // decide lesões e trocas por cansaço antes dos gols, pra já valer na escolha de quem marca
  const subsTimeline = [...planSubstitutions(rng, home), ...planSubstitutions(rng, away)].sort((a, b) => a.minute - b.minute);
  let subPtr = 0;
  const events: MatchEvent[] = [{ minute: 0, type: "kickoff", text: "Bola rolando!" }];
  const applySubsUpTo = (minute: number) => {
    while (subPtr < subsTimeline.length && subsTimeline[subPtr].minute <= minute) {
      const s = subsTimeline[subPtr++];
      applySub(s);
      const team = s.side === "home" ? home : away;
      if (s.reason === "lesão") events.push({ minute: s.minute, type: "injury", side: s.side, text: `${s.out.player.name} sai lesionado` });
      events.push({
        minute: s.minute,
        type: "sub",
        side: s.side,
        text: `Substituição no ${team.team.shortName}: sai ${s.out.player.name}, entra ${s.in.player.name} (${s.reason})`,
      });
    }
  };

  const lh = expectedGoals(home, away, hs, as, homeAdvantage);
  const la = expectedGoals(away, home, as, hs, false);

  const ctrl = (t: TeamState, s: TeamStrength) =>
    s.midfield * (1 + (t.tactics.pressing - 3) * 0.035) * (t.tactics.passingStyle === "short" ? 1.07 : t.tactics.passingStyle === "direct" ? 0.92 : 1);
  const ch = ctrl(home, hs) ** 2 * (homeAdvantage ? 1.08 : 1);
  const ca = ctrl(away, as) ** 2;
  const possession = clamp(Math.round((ch / (ch + ca)) * 100 + normal(rng, 0, 3)), 28, 72);

  const goalsList: { minute: number; side: "home" | "away" }[] = [];
  for (const [t, lambda, side] of [
    [home, lh, "home"],
    [away, la, "away"],
  ] as const) {
    const shotSummary = simulateShots(rng, lambda);
    const pos = side === "home" ? possession : 100 - possession;
    const passes = Math.round(pos * 9 * (t.tactics.passingStyle === "short" ? 1.15 : t.tactics.passingStyle === "direct" ? 0.82 : 1) + normal(rng, 0, 25));
    const acc = clamp(0.8 + ((side === "home" ? hs : as).midfield - 70) / 300 + (t.tactics.passingStyle === "short" ? 0.04 : t.tactics.passingStyle === "direct" ? -0.06 : 0), 0.6, 0.93);
    const press = (side === "home" ? home : away).tactics.pressing;
    Object.assign(t.stats, {
      ...shotSummary,
      possession: pos,
      passes,
      passesCompleted: Math.round(passes * acc),
      corners: poisson(rng, 2 + shotSummary.shots * 0.25),
      fouls: poisson(rng, 11 * (1 + (press - 3) * 0.15)),
      offsides: poisson(rng, 1.8),
      tackles: poisson(rng, 16),
      interceptions: poisson(rng, 9),
      dribbles: poisson(rng, 6),
    });
    for (let i = 0; i < shotSummary.goals; i++) goalsList.push({ minute: randInt(rng, 1, 93), side });
  }
  home.stats.saves = Math.max(0, away.stats.shotsOnTarget - away.stats.goals);
  away.stats.saves = Math.max(0, home.stats.shotsOnTarget - home.stats.goals);

  goalsList.sort((a, b) => a.minute - b.minute);
  const score: [number, number] = [0, 0];
  for (const g of goalsList) {
    applySubsUpTo(g.minute);
    const t = g.side === "home" ? home : away;
    const scorer = pickScorer(rng, t);
    scorer.goals++;
    scorer.shots++;
    scorer.shotsOnTarget++;
    let assistText = "";
    if (rng() < 0.72) {
      const assister = pickAssister(rng, t, scorer);
      assister.assists++;
      assistText = `, assistência de ${assister.player.name}`;
    }
    score[g.side === "home" ? 0 : 1]++;
    const minute = g.minute > 90 ? 90 + (g.minute - 90) / 100 : g.minute;
    events.push({
      minute,
      type: "goal",
      side: g.side,
      score: [...score],
      text: `GOL do ${t.team.shortName}! ${scorer.player.name}${assistText}. ${home.team.shortName} ${score[0]} x ${score[1]} ${away.team.shortName}`,
    });
  }

  applySubsUpTo(999); // garante que as trocas sem gol depois já estejam valendo pra cartões e notas
  for (const t of [home, away]) {
    for (const p of t.players) {
      if (p.minuteIn < 0) continue;
      const minuteOut = p.minuteOut ?? 90;
      const minutesPlayed = Math.max(0, minuteOut - p.minuteIn);
      const intervalRecovery = p.minuteIn < 45 && minuteOut > 45 ? 4 : 0;
      p.energy = Math.max(
        5,
        p.energy - fatiguePerMinute(p, t.tactics, options.weather ?? "clear", options.heavyPitch ?? false) * minutesPlayed + intervalRecovery,
      );
    }
  }

  for (const t of [home, away]) {
    const cards = poisson(rng, 1.9 * (1 + (t.tactics.pressing - 3) * 0.12));
    for (let i = 0; i < cards; i++) {
      const p = weightedPick(rng, onPitch(t).filter((x) => x.slot !== "GK"), (x) => 110 - x.player.attributes.defending);
      p.yellow++;
      t.stats.yellowCards++;
      events.push({ minute: randInt(rng, 5, 90), type: "yellow", side: t.side, text: `Cartão amarelo para ${p.player.name}` });
    }
    if (rng() < 0.08) {
      const p = weightedPick(rng, onPitch(t).filter((x) => x.slot !== "GK"), (x) => 110 - x.player.attributes.defending);
      p.sentOff = true;
      t.stats.redCards++;
      events.push({ minute: randInt(rng, 20, 90), type: "red", side: t.side, text: `Expulso! ${p.player.name}` });
    }
  }

  const [gh, ga] = score;
  for (const [t, gf, gc] of [
    [home, gh, ga],
    [away, ga, gh],
  ] as const) {
    const team = onPitch(t);
    const avgOvr = team.reduce((a, p) => a + overallAt(p.player, p.slot), 0) / team.length;
    for (const p of team) {
      let r = 6.4 + (overallAt(p.player, p.slot) - avgOvr) / 15 + normal(rng, 0, 0.35);
      r += p.goals * 1 + p.assists * 0.6 - p.yellow * 0.3 + Math.sign(gf - gc) * 0.3;
      if (gc === 0 && (p.slot === "GK" || LINE_OF[p.slot] === "DEF")) r += 0.5;
      if (p.slot === "GK") {
        p.saves = t.stats.saves;
        r += t.stats.saves * 0.2 - gc * 0.3;
      }
      p.rating = r;
    }
  }

  events.sort((a, b) => a.minute - b.minute);
  events.push({ minute: 90, type: "fulltime", text: `Fim de jogo: ${home.team.shortName} ${gh} x ${ga} ${away.team.shortName}`, score: [gh, ga] });

  const xgTimeline = [0, 90].map((m) => ({ minute: m, home: m ? Math.round(home.stats.xg * 100) / 100 : 0, away: m ? Math.round(away.stats.xg * 100) / 100 : 0 }));

  // mata-mata: prorrogação (1/3 dos gols esperados) e pênaltis
  let extraTime = false;
  let penalties: [number, number] | undefined;
  const agg = options.aggregate ?? [0, 0];
  if (options.knockout && gh + agg[0] === ga + agg[1] && options.extraTime !== false) {
    extraTime = true;
    events.push({ minute: 90, type: "extratime", text: "Empate no tempo normal. Prorrogação!" });
    for (const [t, lambda, idx] of [
      [home, lh, 0],
      [away, la, 1],
    ] as const) {
      const g = poisson(rng, lambda / 3.2);
      for (let i = 0; i < g; i++) {
        const scorer = pickScorer(rng, t);
        scorer.goals++;
        t.stats.goals++;
        t.stats.shots++;
        t.stats.shotsOnTarget++;
        score[idx]++;
        events.push({ minute: randInt(rng, 91, 120), type: "goal", side: t.side, score: [...score], text: `GOL do ${t.team.shortName} na prorrogação! ${scorer.player.name}` });
      }
    }
  }
  if (options.knockout && score[0] + agg[0] === score[1] + agg[1]) {
    {
      const pens: [number, number] = [0, 0];
      for (let r = 0; r < 30; r++) {
        for (const idx of [0, 1]) if (rng() < 0.76) pens[idx]++;
        if (r >= 4 && pens[0] !== pens[1]) break;
      }
      if (pens[0] === pens[1]) pens[0]++;
      penalties = pens;
      events.push({ minute: 120, type: "shootout", text: `Pênaltis: ${home.team.shortName} ${pens[0]} x ${pens[1]} ${away.team.shortName}` });
    }
    events.sort((a, b) => a.minute - b.minute);
  }
  const th = score[0] + agg[0];
  const ta = score[1] + agg[1];
  const winner: Side | null = penalties ? (penalties[0] > penalties[1] ? "home" : "away") : th > ta ? "home" : ta > th ? "away" : null;

  return {
    mode: "statistical",
    seed,
    home: buildReport(home, hs),
    away: buildReport(away, as),
    events,
    xgTimeline,
    options,
    extraTime,
    penalties,
    winner,
  };
}

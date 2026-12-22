import { clamp, createRng, randInt, weightedPick, type Rng } from "./rng";
import { LINE_OF, MENTALITY_LABEL, ROLE_EFFECTS, overallAt } from "./ratings";
import { attrValue } from "./attributes";
import {
  MAX_SUBS,
  bench,
  buildReport,
  computeStrength,
  createTeamState,
  eff,
  energyFactor,
  onPitch,
  subOptions,
  type PlayerState,
  type TeamState,
} from "./state";
import type {
  MatchEvent,
  MatchOptions,
  MatchResult,
  MatchSetup,
  PlayAction,
  PlayStyle,
  Position,
  RoleAction,
  Side,
  Tactics,
  TeamStrength,
} from "./types";

type ChanceKind = "cross" | "through" | "dribble" | "longShot" | "counter" | "freeKick" | "penalty" | "corner";

const WIDE: Position[] = ["LB", "RB", "LM", "RM", "LW", "RW"];
const SUB_WINDOWS = [46, 58, 66, 74, 82, 91, 106];

/** Períodos: 1º e 2º tempo, 1º e 2º tempo da prorrogação. */
const PERIODS = [
  { start: 0, len: 45 },
  { start: 45, len: 45 },
  { start: 90, len: 15 },
  { start: 105, len: 15 },
];

const styleOf = (t: TeamState): PlayStyle => t.tactics.style ?? "balanced";

/**
 * Partida lance a lance, avançada minuto a minuto. Pode ser rodada inteira (`run`)
 * ou passo a passo (`advance`), o que permite substituições e mudanças táticas do usuário no meio do jogo.
 */
export class DetailedMatch {
  private rng: Rng;
  private home: TeamState;
  private away: TeamState;
  private events: MatchEvent[] = [];
  readonly plays: PlayAction[] = [];
  private xgTimeline: MatchResult["xgTimeline"] = [];
  private minute = 0;
  private str: Record<Side, TeamStrength>;
  private initialStr: Record<Side, TeamStrength>;
  private period = 0;
  private periodMinute = 0;
  private stoppage: number[];
  private finished = false;
  private extraTime = false;
  private shootout: [number, number] | null = null;
  private opts: Required<Pick<MatchOptions, "homeAdvantage" | "weather" | "heavyPitch" | "knockout">> & MatchOptions;

  constructor(
    homeSetup: MatchSetup,
    awaySetup: MatchSetup,
    private seed: number,
    options: MatchOptions = {},
  ) {
    this.opts = { homeAdvantage: true, weather: "clear", heavyPitch: false, knockout: false, ...options };
    this.rng = createRng(seed);
    this.home = createTeamState("home", homeSetup, options.condition);
    this.away = createTeamState("away", awaySetup, options.condition);
    this.str = { home: computeStrength(this.home), away: computeStrength(this.away) };
    this.initialStr = { ...this.str };
    this.stoppage = [randInt(this.rng, 1, 4), randInt(this.rng, 2, 6), randInt(this.rng, 0, 2), randInt(this.rng, 1, 3)];
  }

  get isFinished() {
    return this.finished;
  }

  get options(): MatchOptions {
    return this.opts;
  }

  get currentMinute() {
    return this.minute;
  }

  run(): MatchResult {
    while (this.advance());
    return this.snapshot();
  }

  /** Avança um minuto (ou uma transição de período). Retorna false quando a partida acabou. */
  advance(): boolean {
    if (this.finished) return false;
    if (this.period === 0) {
      this.period = 1;
      this.log({ minute: 0, type: "kickoff", text: this.kickoffText() });
      this.rec("kickoff", "home");
      return true;
    }
    const per = PERIODS[this.period - 1];
    this.periodMinute++;
    if (this.periodMinute > per.len + this.stoppage[this.period - 1]) {
      this.endPeriod();
      return !this.finished;
    }
    const m = per.start + Math.min(this.periodMinute, per.len) + Math.max(0, this.periodMinute - per.len) / 100;
    this.playMinute(m);
    return true;
  }

  private kickoffText() {
    const w = { clear: "", rain: " Chove forte.", heat: " Calor intenso.", cold: " Noite fria." }[this.opts.weather];
    const ref = this.opts.referee ? ` Árbitro: ${this.opts.referee.name}.` : "";
    return `Bola rolando!${w}${ref}`;
  }

  private endPeriod() {
    const agg = this.opts.aggregate ?? [0, 0];
    const tied = this.home.stats.goals + agg[0] === this.away.stats.goals + agg[1];
    if (this.period === 1) {
      this.minute = 45;
      this.log({ minute: 45, type: "halftime", text: `Intervalo: ${this.scoreText()}`, score: this.score() });
      this.rec("halftime", "home");
      this.recover(8);
      this.startPeriod(2, "away");
    } else if (this.period === 2 && this.opts.knockout && tied && this.opts.extraTime === false) {
      this.penaltyShootout();
      this.finish();
    } else if (this.period === 2 && this.opts.knockout && tied) {
      this.minute = 90;
      this.extraTime = true;
      this.log({ minute: 90, type: "extratime", text: `Empate no tempo normal: ${this.scoreText()}. Vamos para a prorrogação!` });
      this.rec("halftime", "home", undefined, { kind: "extratime" });
      this.recover(3);
      this.startPeriod(3, "home");
    } else if (this.period === 3) {
      this.minute = 105;
      this.rec("halftime", "home", undefined, { kind: "et-half" });
      this.startPeriod(4, "away");
    } else {
      if (this.period === 4 && tied) this.penaltyShootout();
      this.finish();
    }
  }

  private startPeriod(n: number, kickoff: Side) {
    this.period = n;
    this.periodMinute = 0;
    this.rec("kickoff", kickoff);
  }

  private recover(amount: number) {
    for (const t of [this.home, this.away]) for (const p of onPitch(t)) p.energy = Math.min(100, p.energy + amount);
  }

  private finish() {
    const final = this.extraTime ? 120 : 90;
    this.minute = final;
    const pens = this.shootout ? ` (pênaltis ${this.shootout[0]} x ${this.shootout[1]})` : "";
    this.log({ minute: final, type: "fulltime", text: `Fim de jogo: ${this.scoreText()}${pens}`, score: this.score() });
    this.rec("fulltime", "home");
    this.finalizeRatings();
    this.finished = true;
  }

  /** Resultado no estado atual (parcial durante o jogo, final depois do apito). */
  snapshot(): MatchResult {
    const totalTicks = this.home.possessionTicks + this.away.possessionTicks || 1;
    this.home.stats.possession = Math.round((this.home.possessionTicks / totalTicks) * 100);
    this.away.stats.possession = 100 - this.home.stats.possession;
    const [h, a] = this.score();
    let winner: Side | null = h > a ? "home" : a > h ? "away" : null;
    if (this.opts.aggregate) {
      const th = h + this.opts.aggregate[0];
      const ta = a + this.opts.aggregate[1];
      winner = th > ta ? "home" : ta > th ? "away" : null;
    }
    if (this.shootout) winner = this.shootout[0] > this.shootout[1] ? "home" : "away";
    return {
      mode: "detailed",
      seed: this.seed,
      home: buildReport(this.home, this.initialStr.home),
      away: buildReport(this.away, this.initialStr.away),
      events: this.events,
      xgTimeline: this.xgTimeline,
      plays: this.plays,
      options: this.opts,
      extraTime: this.extraTime,
      penalties: this.shootout ?? undefined,
      winner,
      benches: {
        home: bench(this.home).map((p) => ({ id: p.player.id, name: p.player.name, number: p.player.number, pace: p.player.attributes.pace, position: p.player.position })),
        away: bench(this.away).map((p) => ({ id: p.player.id, name: p.player.name, number: p.player.number, pace: p.player.attributes.pace, position: p.player.position })),
      },
    };
  }

  // ---------- controle do usuário ----------

  team(side: Side) {
    return side === "home" ? this.home : this.away;
  }

  /** Entrega ou remove o controle humano de um lado sem reiniciar a partida. */
  setManual(side: Side, enabled: boolean): void {
    this.opts.manual = { ...this.opts.manual, [side]: enabled };
  }

  /** Substituição pedida pelo usuário. Retorna mensagem de erro ou null. */
  userSubstitute(side: Side, outId: string, inId: string): string | null {
    const t = this.team(side);
    if (this.finished) return "A partida já acabou";
    if (t.subsUsed >= MAX_SUBS) return "Limite de substituições atingido";
    const out = onPitch(t).find((p) => p.player.id === outId);
    const inn = subOptions(t).find((p) => p.player.id === inId);
    if (!out || !inn) return "Jogador indisponível";
    this.substitute(t, out, inn, out.slot, "opção do treinador");
    return null;
  }

  userTactics(side: Side, tactics: Tactics) {
    const t = this.team(side);
    const changedFormation = tactics.formation !== t.tactics.formation;
    t.tactics = { ...tactics, formation: t.tactics.formation };
    t.initialMentality = tactics.mentality;
    this.log({
      minute: this.minute,
      type: "tactic",
      side,
      text: `${t.team.shortName} muda a tática: ${MENTALITY_LABEL[tactics.mentality]}, pressão ${tactics.pressing}, ritmo ${tactics.tempo}${changedFormation ? " (formação mantida até o intervalo)" : ""}`,
    });
  }

  // ---------- fluxo do minuto ----------

  private playMinute(minute: number) {
    this.minute = minute;
    const whole = Math.floor(minute);
    if (minute === whole) {
      // plano de jogo: confere a cada minuto (vale também para quem controla o time ao vivo)
      for (const [t, o] of [
        [this.home, this.away],
        [this.away, this.home],
      ] as const)
        if (t.tactics.plan) this.tacticalAdjustments(t, o);
    }
    if (minute === whole && SUB_WINDOWS.includes(whole)) {
      for (const [t, o] of [
        [this.home, this.away],
        [this.away, this.home],
      ] as const) {
        if (this.opts.manual?.[t.side]) continue;
        if (!t.tactics.plan) this.tacticalAdjustments(t, o);
        this.autoSubs(t);
      }
    }
    this.applyFatigue(this.home);
    this.applyFatigue(this.away);
    this.checkInjury(this.home);
    this.checkInjury(this.away);
    for (const t of [this.home, this.away]) t.momentum *= 0.93;

    this.str = { home: this.boosted(this.home), away: this.boosted(this.away) };
    if (minute === whole) {
      const energies: Record<string, number> = {};
      for (const p of [...onPitch(this.home), ...onPitch(this.away)]) energies[p.player.id] = Math.round(p.energy);
      this.rec("energy", "home", undefined, { energies });
    }

    const avgTempo = (this.home.tactics.tempo + this.away.tactics.tempo) / 2;
    const phases = 1 + (this.rng() < 0.55 + (avgTempo - 3) * 0.12 ? 1 : 0);
    for (let i = 0; i < phases; i++) {
      const [att, def] = this.rng() < this.possessionChance() ? [this.home, this.away] : [this.away, this.home];
      this.playPhase(att, def);
    }

    if (minute === whole) {
      this.xgTimeline.push({
        minute: whole,
        home: Math.round(this.home.stats.xg * 100) / 100,
        away: Math.round(this.away.stats.xg * 100) / 100,
      });
    }
  }

  /** Força dos setores com embalo e entrosamento aplicados. */
  private boosted(t: TeamState): TeamStrength {
    const s = computeStrength(t);
    const k = 1 + t.momentum * 0.05 + ((t.team.chemistry ?? 70) - 70) / 1000;
    return { ...s, attack: s.attack * k, midfield: s.midfield * k, defense: s.defense * (1 + t.momentum * 0.02) };
  }

  private possessionChance(): number {
    const ctrl = (t: TeamState, s: TeamStrength) => {
      let c = s.midfield;
      c *= 1 + (t.tactics.pressing - 3) * 0.035;
      if (t.tactics.passingStyle === "short") c *= 1.07;
      if (t.tactics.passingStyle === "direct") c *= 0.92;
      if (t.tactics.defensiveLine === "high") c *= 1.03;
      if (t.tactics.defensiveLine === "low") c *= 0.95;
      c *= 1 + t.tactics.mentality * 0.02;
      c *= { balanced: 1, "tiki-taka": 1.06, counter: 0.9, "long-ball": 0.93, gegenpress: 1.03 }[styleOf(t)] ?? 1;
      return Number.isFinite(c) && c > 0 ? c : s.midfield || 60;
    };
    const h = ctrl(this.home, this.str.home) ** 2 * (this.opts.homeAdvantage ? 1.08 : 1);
    const a = ctrl(this.away, this.str.away) ** 2;
    const p = h / (h + a);
    return Number.isFinite(p) ? clamp(p, 0.25, 0.75) : 0.5;
  }

  // ---------- fase de ataque ----------

  private playPhase(att: TeamState, def: TeamState) {
    att.possessionTicks += 5;
    const as = this.strOf(att);
    const ds = this.strOf(def);
    const rain = this.opts.weather === "rain";

    // falta no meio-campo
    const foulBase = 0.12 * (1 + (def.tactics.pressing - 3) * 0.18) * (rain ? 1.1 : 1) * (def.tactics.marking === "man" ? 1.08 : 1);
    if (this.rng() < foulBase) {
      this.commitFoul(def, att, false);
      return;
    }

    const [minP, maxP0] =
      att.tactics.passingStyle === "short" ? [4, 9] : att.tactics.passingStyle === "mixed" ? [3, 7] : [1, 4];
    let maxP = maxP0;
    if (styleOf(att) === "tiki-taka") maxP += 2;
    if (styleOf(att) === "long-ball") maxP = Math.max(minP, maxP - 2);
    const nPasses = randInt(this.rng, minP, maxP);
    let lastPasser: PlayerState | undefined;
    const chem = ((att.team.chemistry ?? 70) - 70) / 1000;

    for (let i = 0; i < nPasses; i++) {
      const passer = this.pickPasser(att, lastPasser);
      this.rec("pass", att.side, passer, { zone: 0.15 + 0.5 * (i / nPasses) });
      const style = att.tactics.passingStyle === "short" ? 0.03 : att.tactics.passingStyle === "direct" ? -0.07 : 0;
      const defPress = def.tactics.pressing + (styleOf(def) === "gegenpress" ? 1 : 0);
      const pOk = clamp(
        0.87 +
          (eff(passer, "passing") - 70) / 220 -
          (defPress - 3) * 0.013 -
          (att.tactics.tempo - 3) * 0.008 +
          style +
          chem +
          (styleOf(att) === "tiki-taka" ? 0.015 : 0) -
          (rain ? 0.025 : 0) -
          (this.opts.heavyPitch ? 0.015 : 0) -
          (ds.midfield - as.midfield) / 400,
        0.55,
        0.97,
      );
      passer.passes++;
      att.stats.passes++;
      att.possessionTicks += 0.5;
      this.safePasses(att, this.rng() < (att.tactics.passingStyle === "short" ? 0.9 : att.tactics.passingStyle === "mixed" ? 0.6 : 0.3) ? 1 : 0);
      if (this.rng() < pOk) {
        passer.passesCompleted++;
        att.stats.passesCompleted++;
        passer.rating += 0.008;
        lastPasser = passer;
      } else {
        passer.rating -= 0.03;
        this.creditDefensiveAction(def, this.rng() < 0.6 ? "interception" : "tackle");
        this.maybeCounter(def, att);
        return;
      }
    }

    const diff =
      0.6 * as.attack * (1 + att.tactics.mentality * 0.05) +
      0.4 * as.midfield -
      (0.7 * ds.defense * (1 - def.tactics.mentality * 0.04) + 0.3 * ds.midfield);
    const lineBonus = def.tactics.defensiveLine === "low" ? -0.04 : def.tactics.defensiveLine === "high" ? 0.03 : 0;
    const pEntry = clamp(0.33 + diff / 110 + att.tactics.mentality * 0.03 + lineBonus + chem * 5, 0.12, 0.65);

    if (this.rng() >= pEntry) {
      if (this.rng() < 0.07 + (def.tactics.defensiveLine === "low" ? 0.05 : 0)) {
        const shooter = this.pickShooter(att, ["MID", "ATT"], undefined, "longShots");
        this.shoot(att, def, shooter, 0.03 + this.rng() * 0.03, undefined, "longShot");
      }
      return;
    }

    // lance polêmico: árbitro permissivo deixa passar contato na área
    const strict = this.opts.referee?.strictness ?? 3;
    if (this.rng() < 0.004 * (6 - strict)) {
      const victim = this.pickShooter(att, ["ATT", "MID"]);
      this.rec("ref", att.side, victim, { kind: "no-penalty" });
      this.log({ minute: this.minute, type: "referee", side: att.side, text: `${att.team.shortName} reclama de pênalti em ${victim.player.name}, mas ${this.opts.referee?.name ?? "o árbitro"} manda seguir` });
    }

    // falta perto da área
    if (this.rng() < 0.11 * (1 + (def.tactics.pressing - 3) * 0.15)) {
      const foul = this.commitFoul(def, att, true);
      if (foul === "penalty") {
        att.penalties++;
        this.shoot(att, def, this.taker(att, "penalty"), 0.76, undefined, "penalty");
      } else if (this.rng() < 0.35) {
        this.shoot(att, def, this.taker(att, "freeKick"), 0.05 + this.rng() * 0.03, undefined, "freeKick");
      } else {
        this.headerChance(att, def, this.taker(att, "freeKick"), this.taker(att, "freeKick"));
      }
      return;
    }

    this.createChance(att, def, lastPasser);
  }

  /** Cobrador de bola parada: o definido pelo time (se em campo) ou o melhor no fundamento. */
  private taker(t: TeamState, kind: "penalty" | "freeKick" | "corner"): PlayerState {
    const wanted = t.team.setPieces?.[kind];
    const chosen = wanted && onPitch(t).find((p) => p.player.id === wanted);
    if (chosen) return chosen;
    const score = (p: PlayerState) =>
      kind === "penalty"
        ? eff(p, "shooting") * 0.7 + eff(p, "leadership") * 0.3
        : kind === "freeKick"
          ? eff(p, "longShots") * 0.6 + eff(p, "passing") * 0.4
          : eff(p, "passing") * 0.5 + eff(p, "vision") * 0.5;
    return onPitch(t)
      .filter((p) => p.slot !== "GK")
      .reduce((a, b) => (score(b) > score(a) ? b : a));
  }

  private createChance(att: TeamState, def: TeamState, lastPasser?: PlayerState) {
    const attackers = onPitch(att).filter((p) => p.slot !== "GK");
    const avg = (arr: PlayerState[], k: Parameters<typeof eff>[1]) =>
      arr.reduce((a, p) => a + eff(p, k), 0) / (arr.length || 1);
    const fwd = attackers.filter((p) => LINE_OF[p.slot] === "ATT" || p.slot === "CAM");
    const st = styleOf(att);

    const weights: Record<"cross" | "through" | "dribble" | "longShot", number> = {
      cross:
        (att.tactics.width === "wide" ? 3.2 : att.tactics.width === "normal" ? 2 : 0.9) *
        (def.tactics.width === "narrow" ? 1.25 : 1) *
        (st === "long-ball" ? 1.6 : 1),
      through: Math.max(
        0.4,
        2 +
          (avg(fwd, "pace") - 70) / 15 +
          (def.tactics.defensiveLine === "high" ? 1.5 : def.tactics.defensiveLine === "low" ? -0.9 : 0) +
          (att.tactics.passingStyle === "direct" ? 0.8 : 0) +
          (st === "counter" ? 0.8 : 0),
      ),
      dribble: Math.max(0.4, 1.6 + (avg(fwd, "dribbling") - 70) / 15 + (att.tactics.width === "narrow" ? 0.4 : 0) - (this.opts.heavyPitch ? 0.4 : 0)),
      longShot: (1 + (def.tactics.defensiveLine === "low" ? 1 : 0)) * (st === "tiki-taka" ? 0.6 : 1),
    };
    const kind = weightedPick(this.rng, Object.keys(weights) as (keyof typeof weights)[], (k) => weights[k]);
    const defenders = onPitch(def).filter((p) => LINE_OF[p.slot] === "DEF" || p.slot === "CDM");
    const defender = defenders.length ? weightedPick(this.rng, defenders, (p) => eff(p, "defending") * this.role(def, p, "defend")) : onPitch(def)[0];

    if (kind === "longShot") {
      this.shoot(att, def, this.pickShooter(att, ["MID", "ATT"], undefined, "longShots"), 0.025 + this.rng() * 0.04, lastPasser, "longShot");
      return;
    }

    if (kind === "cross") {
      const crosser = weightedPick(this.rng, attackers, (p) => (WIDE.includes(p.slot) ? 3 : 0.3) * eff(p, "passing") * this.role(att, p, "cross"));
      this.rec("cross", att.side, crosser, { zone: 0.85 });
      this.headerChance(att, def, crosser, crosser);
      return;
    }

    if (kind === "through") {
      const passer = weightedPick(this.rng, attackers, (p) => (LINE_OF[p.slot] === "MID" ? 3 : 1) * eff(p, "vision") ** 2 * this.role(att, p, "keypass"));
      const runner = this.pickShooter(att, ["ATT", "MID"], passer, "pace", "runner");
      this.rec("through", att.side, passer, { target: runner.player.id, zone: 0.75 });
      const trap = def.tactics.offsideTrap;
      const pOffside =
        0.1 + (def.tactics.defensiveLine === "high" ? 0.1 : def.tactics.defensiveLine === "low" ? -0.05 : 0) + (trap ? 0.08 : 0);
      if (this.rng() < pOffside) {
        att.stats.offsides++;
        const lastDef = defenders.length ? defenders.reduce((a, b) => (eff(b, "pace") < eff(a, "pace") ? b : a)) : defender;
        this.rec("offside", att.side, runner, { zone: 0.85, target: lastDef.player.id });
        runner.rating -= 0.05;
        return;
      }
      const pWin = clamp(
        0.42 +
          ((eff(passer, "vision") + eff(runner, "pace")) / 2 - (eff(defender, "pace") + eff(defender, "defending")) / 2) / 90 +
          (trap ? 0.08 : 0),
        0.18,
        0.78,
      );
      if (this.rng() < pWin) {
        passer.keyPasses++;
        passer.rating += 0.12;
        this.shoot(att, def, runner, 0.17 + this.rng() * 0.22, passer, "through");
      } else {
        this.defenseWins(att, def, defender);
      }
      return;
    }

    const dribbler = this.pickShooter(att, ["ATT", "MID"], undefined, "dribbling", "dribble");
    this.rec("dribble", att.side, dribbler, { target: defender.player.id, zone: 0.8 });
    const pBeat = clamp(
      0.45 +
        (eff(dribbler, "dribbling") - eff(defender, "defending")) / 80 -
        (def.tactics.marking === "man" ? 0.03 : 0) -
        (this.opts.heavyPitch ? 0.04 : 0),
      0.2,
      0.78,
    );
    if (this.rng() < pBeat) {
      dribbler.dribbles++;
      att.stats.dribbles++;
      dribbler.rating += 0.1;
      defender.rating -= 0.05;
      this.shoot(att, def, dribbler, 0.07 + this.rng() * 0.14, lastPasser, "dribble");
    } else {
      this.defenseWins(att, def, defender);
    }
  }

  private headerChance(att: TeamState, def: TeamState, provider?: PlayerState, crosser?: PlayerState) {
    const target = this.pickShooter(att, ["ATT", "MID", "DEF"], crosser, "heading", "header");
    const defLine = onPitch(def).filter((p) => LINE_OF[p.slot] === "DEF");
    const defAerial = defLine.reduce((a, p) => a + eff(p, "heading") + eff(p, "defending"), 0) / (2 * Math.max(1, defLine.length));
    const quality = crosser ? eff(crosser, "passing") : 65;
    const zonal = def.tactics.marking === "zonal" ? 0.03 : 0;
    const longBall = styleOf(att) === "long-ball" ? 0.05 : 0;
    const pWin = clamp(0.36 + ((eff(target, "heading") + quality) / 2 - defAerial) / 90 - zonal + longBall, 0.15, 0.65);
    if (this.rng() < pWin) {
      if (provider) {
        provider.keyPasses++;
        provider.rating += 0.1;
      }
      this.shoot(att, def, target, 0.06 + this.rng() * 0.1, provider, "cross");
    } else {
      const defender = weightedPick(this.rng, onPitch(def), (p) => (LINE_OF[p.slot] === "DEF" ? eff(p, "heading") : 1));
      defender.rating += 0.06;
      this.rec("clearance", def.side, defender, { zone: 0.1 });
      if (this.rng() < 0.42) this.corner(att, def);
    }
  }

  private corner(att: TeamState, def: TeamState) {
    att.stats.corners++;
    const taker = this.taker(att, "corner");
    this.rec("corner", att.side, taker, { zone: 1 });
    if (this.rng() < 0.3) {
      const target = this.pickShooter(att, ["DEF", "ATT", "MID"], taker, "heading", "header");
      this.shoot(att, def, target, 0.04 + this.rng() * 0.07, taker, "corner");
    }
  }

  private defenseWins(att: TeamState, def: TeamState, defender: PlayerState) {
    if (this.rng() < 0.55) {
      defender.tackles++;
      def.stats.tackles++;
      this.rec("tackle", def.side, defender, { zone: 0.15 });
    } else {
      defender.interceptions++;
      def.stats.interceptions++;
      this.rec("interception", def.side, defender, { zone: 0.15 });
    }
    defender.rating += 0.12;
    if (this.rng() < 0.36) this.corner(att, def);
    else this.maybeCounter(def, att);
  }

  private maybeCounter(team: TeamState, opp: TeamState) {
    const fwd = onPitch(team).filter((p) => LINE_OF[p.slot] === "ATT");
    if (!fwd.length) return;
    const pace = fwd.reduce((a, p) => a + eff(p, "pace"), 0) / fwd.length;
    const p =
      0.035 +
      (opp.tactics.defensiveLine === "high" ? 0.035 : 0) +
      Math.max(0, opp.tactics.mentality) * 0.015 +
      (pace - 70) / 800 +
      (team.tactics.passingStyle === "direct" ? 0.015 : 0) +
      (styleOf(team) === "counter" ? 0.04 : 0) -
      (styleOf(opp) === "gegenpress" ? 0.015 : 0);
    if (this.rng() < p) {
      const runner = weightedPick(this.rng, fwd, (x) => eff(x, "pace") + eff(x, "shooting"));
      const others = onPitch(team).filter((x) => x !== runner && x.slot !== "GK");
      const provider = others.length ? weightedPick(this.rng, others, (x) => eff(x, "vision")) : undefined;
      if (provider) {
        provider.keyPasses++;
        provider.rating += 0.08;
      }
      team.possessionTicks++;
      if (provider) this.rec("pass", team.side, provider, { zone: 0.4 });
      this.rec("counter", team.side, runner, { zone: 0.8 });
      this.shoot(team, opp, runner, 0.15 + this.rng() * 0.2, provider, "counter");
    }
  }

  // ---------- finalização ----------

  private shoot(att: TeamState, def: TeamState, shooter: PlayerState, baseXg: number, assister: PlayerState | undefined, kind: ChanceKind) {
    let xg = baseXg;
    const finishing = kind === "longShot" || kind === "freeKick" ? eff(shooter, "longShots") : kind === "cross" || kind === "corner" ? eff(shooter, "heading") : eff(shooter, "shooting");
    if (kind !== "penalty") {
      xg *= 0.75 + finishing / 200;
      const as = this.strOf(att);
      const ds = this.strOf(def);
      xg *= clamp(1 + (as.attack - ds.defense) / 200, 0.8, 1.2);
      xg = clamp(xg * 0.6, 0.01, 0.8);
    }
    shooter.shots++;
    shooter.xg += xg;
    att.stats.shots++;
    att.stats.xg += xg;
    if (xg >= 0.2) att.stats.bigChances++;

    const gk = onPitch(def).find((p) => p.slot === "GK");
    const gkVal = gk ? eff(gk, "goalkeeping") : 30;

    if (kind !== "penalty") {
      const pBlock = (kind === "longShot" ? 0.28 : 0.13) * (0.8 + this.strOf(def).defense / 350);
      if (this.rng() < pBlock) {
        att.stats.shotsBlocked++;
        shooter.rating -= 0.03;
        this.rec("shot", att.side, shooter, { outcome: "blocked", xg, kind });
        if (this.rng() < 0.4) this.corner(att, def);
        return;
      }
    }

    // pé fraco: parte das finalizações sai com a perna ruim
    const weak = kind !== "penalty" && kind !== "cross" && kind !== "corner" && this.rng() < 0.28 ? (5 - attrValue(shooter.player, "weakFoot")) * 0.035 : 0;
    const pressure = kind === "penalty" ? (eff(shooter, "leadership") - 60) / 400 : 0;
    const pOn =
      kind === "penalty"
        ? clamp(0.9 + pressure, 0.8, 0.97)
        : clamp(0.36 + (finishing - 70) / 200 + xg * 0.5 - weak - (this.opts.weather === "rain" ? 0.02 : 0), 0.18, 0.85);
    if (this.rng() >= pOn) {
      shooter.rating -= 0.06;
      const woodwork = this.rng() < 0.08;
      this.rec("shot", att.side, shooter, { outcome: "miss", xg, kind: woodwork ? `${kind}:post` : kind });
      if (kind === "penalty") this.penaltyMiss(att, shooter, woodwork ? "na trave" : "para fora");
      else if (woodwork) this.log({ minute: this.minute, type: "chance", side: att.side, xg, text: `Na trave! ${shooter.player.name} quase marca` });
      else if (xg >= 0.2) this.log({ minute: this.minute, type: "chance", side: att.side, xg, text: `${shooter.player.name} perde chance clara (xG ${xg.toFixed(2)})` });
      if (!woodwork && xg >= 0.15) att.momentum = Math.min(1, att.momentum + 0.04);
      return;
    }

    shooter.shotsOnTarget++;
    att.stats.shotsOnTarget++;
    shooter.rating += 0.1;

    const gkFactor = clamp(1.1 - (gkVal - 70) / 100, 0.72, 1.45);
    const pGoal = kind === "penalty" ? clamp(0.85 * gkFactor, 0.6, 0.95) : clamp((xg / 0.45) * gkFactor, 0.02, 0.93);

    if (this.rng() < pGoal) {
      this.rec("shot", att.side, shooter, {
        outcome: "goal",
        xg,
        kind,
        score: [this.home.stats.goals + (att.side === "home" ? 1 : 0), this.away.stats.goals + (att.side === "away" ? 1 : 0)],
      });
      this.goal(att, def, shooter, assister, xg, kind);
    } else {
      def.stats.saves++;
      this.rec("shot", att.side, shooter, { outcome: "saved", xg, kind, target: gk?.player.id });
      if (gk) {
        gk.saves++;
        gk.rating += 0.25 + xg * 0.8;
      }
      if (kind === "penalty") this.penaltyMiss(att, shooter, `defendido por ${gk?.player.name ?? "goleiro"}`);
      else if (xg >= 0.18)
        this.log({ minute: this.minute, type: "chance", side: att.side, xg, text: `Grande defesa de ${gk?.player.name ?? "goleiro"} em finalização de ${shooter.player.name}` });
      if (this.rng() < 0.42) this.corner(att, def);
    }
  }

  private goal(att: TeamState, def: TeamState, shooter: PlayerState, assister: PlayerState | undefined, xg: number, kind: ChanceKind) {
    att.stats.goals++;
    shooter.goals++;
    shooter.rating += 1.0;
    let assistText = "";
    if (assister && assister !== shooter && kind !== "penalty") {
      assister.assists++;
      assister.rating += 0.6;
      assistText = `, assistência de ${assister.player.name}`;
    }
    for (const p of onPitch(def)) {
      if (p.slot === "GK") p.rating -= 0.35;
      else if (LINE_OF[p.slot] === "DEF") p.rating -= 0.15;
    }
    for (const p of onPitch(att)) p.rating += 0.05;

    // embalo: quem marca cresce; quem sofre se abala, menos se tiver líderes em campo
    const captain = onPitch(def).find((p) => p.player.id === def.tactics.captain);
    const leaders = Math.max(
      onPitch(def).reduce((a, p) => Math.max(a, attrValue(p.player, "leadership")), 0),
      captain ? attrValue(captain.player, "leadership") + 8 : 0,
    );
    att.momentum = Math.min(1, att.momentum + 0.35);
    def.momentum = Math.max(-1, def.momentum - 0.35 * (1.3 - leaders / 100));

    const how: Record<ChanceKind, string> = {
      cross: "de cabeça após cruzamento",
      through: "na cara do goleiro após enfiada",
      dribble: "após drible",
      longShot: "em chute de fora da área",
      counter: "em contra-ataque",
      freeKick: "de falta",
      penalty: "de pênalti",
      corner: "após escanteio",
    };
    this.log({
      minute: this.minute,
      type: "goal",
      side: att.side,
      xg,
      score: this.score(),
      text: `GOL do ${att.team.shortName}! ${shooter.player.name} ${how[kind]}${assistText}. ${this.scoreText()}`,
    });
  }

  private penaltyMiss(att: TeamState, shooter: PlayerState, how: string) {
    shooter.rating -= 0.6;
    this.log({ minute: this.minute, type: "penalty-miss", side: att.side, text: `${shooter.player.name} perde o pênalti, ${how}` });
  }

  private penaltyShootout() {
    const order = (t: TeamState) =>
      onPitch(t)
        .filter((p) => !p.sentOff)
        .sort((a, b) => eff(b, "shooting") + eff(b, "leadership") * 0.4 - (eff(a, "shooting") + eff(a, "leadership") * 0.4));
    const takers = { home: order(this.home), away: order(this.away) };
    const score: [number, number] = [0, 0];
    const taken = [0, 0];
    this.minute = 120;
    this.log({ minute: 120, type: "shootout", text: "Disputa de pênaltis!" });
    this.rec("halftime", "home", undefined, { kind: "shootout" });
    for (let round = 0; round < 30; round++) {
      for (const side of ["home", "away"] as const) {
        const idx = side === "home" ? 0 : 1;
        const t = this.team(side);
        const opp = this.team(side === "home" ? "away" : "home");
        const list = takers[side];
        const taker = list[round % list.length];
        const gk = onPitch(opp).find((p) => p.slot === "GK");
        const nerves = round >= 4 ? 0.04 : 0;
        const pScore = clamp(
          0.76 + (eff(taker, "shooting") - 75) / 300 + (eff(taker, "leadership") - 60) / 500 - ((gk ? eff(gk, "goalkeeping") : 40) - 75) / 250 - nerves,
          0.5,
          0.92,
        );
        const r = this.rng();
        const outcome = r < pScore ? "goal" : r < pScore + (1 - pScore) * 0.6 ? "saved" : "miss";
        taken[idx]++;
        if (outcome === "goal") score[idx]++;
        else if (outcome === "saved" && gk) gk.rating += 0.4;
        else taker.rating -= 0.3;
        this.rec("shootout", side, taker, { outcome, target: gk?.player.id, score: [...score] as [number, number] });
        this.log({
          minute: 120,
          type: "shootout",
          side,
          text: `${t.team.shortName}: ${taker.player.name} ${outcome === "goal" ? "converte" : outcome === "saved" ? `para em ${gk?.player.name ?? "goleiro"}` : "manda para fora"} (${score[0]} x ${score[1]})`,
        });
        // decisão antecipada nas 5 primeiras cobranças
        if (round < 5) {
          const left = [5 - taken[0], 5 - taken[1]];
          if (score[0] + left[0] < score[1] || score[1] + left[1] < score[0]) {
            this.shootout = score;
            return;
          }
        }
      }
      if (round >= 4 && score[0] !== score[1]) {
        this.shootout = score;
        return;
      }
    }
    this.shootout = score[0] === score[1] ? [score[0] + 1, score[1]] : score;
  }

  // ---------- faltas e cartões ----------

  private commitFoul(def: TeamState, att: TeamState, dangerous: boolean): "penalty" | "freeKick" | "foul" {
    const fouler = weightedPick(this.rng, onPitch(def).filter((p) => p.slot !== "GK"), (p) =>
      (LINE_OF[p.slot] === "DEF" ? (dangerous ? 3 : 1.5) : LINE_OF[p.slot] === "MID" ? 2 : 0.8) *
      (110 - eff(p, "defending")) *
      (0.6 + attrValue(p.player, "aggression") / 125),
    );
    fouler.fouls++;
    fouler.rating -= 0.08;
    def.stats.fouls++;
    this.rec("foul", def.side, fouler, { zone: dangerous ? 0.15 : 0.5 });

    const strict = this.opts.referee?.strictness ?? 3;
    const pYellow =
      ((dangerous ? 0.26 : 0.13) + (def.tactics.pressing - 3) * 0.02 + (fouler.energy < 50 ? 0.04 : 0) + (attrValue(fouler.player, "aggression") - 65) / 600) *
      (0.7 + strict * 0.1);
    const r = this.rng();
    if (r < 0.003 * (0.6 + strict * 0.15)) this.sendOff(def, fouler, "vermelho direto");
    else if (r < pYellow) this.yellow(def, fouler);

    if (!dangerous) return "foul";
    return this.rng() < 0.11 + strict * 0.012 ? "penalty" : "freeKick";
  }

  private yellow(team: TeamState, p: PlayerState) {
    p.yellow++;
    team.stats.yellowCards++;
    p.rating -= 0.3;
    if (p.yellow >= 2) {
      this.sendOff(team, p, "segundo amarelo");
    } else {
      this.log({ minute: this.minute, type: "yellow", side: team.side, text: `Cartão amarelo para ${p.player.name}` });
      this.rec("yellow", team.side, p);
    }
  }

  private sendOff(team: TeamState, p: PlayerState, reason: string) {
    if (!p.onPitch) return;
    p.onPitch = false;
    p.sentOff = true;
    p.minuteOut = Math.floor(this.minute);
    p.rating -= 1.5;
    team.stats.redCards++;
    team.momentum = Math.max(-1, team.momentum - 0.2);
    this.rec("red", team.side, p);
    this.log({ minute: this.minute, type: "red", side: team.side, text: `Expulso! ${p.player.name} (${reason})` });

    if (p.slot === "GK" && team.subsUsed < MAX_SUBS) {
      const reserve = subOptions(team).find((b) => b.player.position === "GK") ?? bench(team).find((b) => b.player.position === "GK");
      const out = onPitch(team)
        .filter((x) => LINE_OF[x.slot] === "ATT" || LINE_OF[x.slot] === "MID")
        .sort((a, b) => a.energy - b.energy)[0];
      if (reserve && out) this.substitute(team, out, reserve, "GK", "goleiro reserva após expulsão");
    }
  }

  // ---------- físico, lesões, substituições, ajustes ----------

  private applyFatigue(t: TeamState) {
    const tactical =
      (1 + (t.tactics.tempo - 3) * 0.08 + (t.tactics.pressing - 3) * 0.1 + (styleOf(t) === "gegenpress" ? 0.1 : 0)) *
      (this.opts.weather === "heat" ? 1.25 : this.opts.weather === "cold" ? 0.95 : 1) *
      (this.opts.heavyPitch ? 1.1 : 1);
    for (const p of onPitch(t)) {
      const base = 0.48 * (1.5 - p.player.attributes.stamina / 100) * tactical;
      p.energy = Math.max(5, p.energy - base * (p.slot === "GK" ? 0.3 : 1) * (0.8 + this.rng() * 0.4));
    }
  }

  private checkInjury(t: TeamState) {
    if (this.rng() >= 0.0011 * (this.opts.heavyPitch ? 1.3 : 1)) return;
    const candidates = onPitch(t);
    const p = weightedPick(this.rng, candidates, (x) => 120 - x.energy);
    p.injured = true;
    this.log({ minute: this.minute, type: "injury", side: t.side, text: `${p.player.name} sente lesão` });
    const repl = this.bestReplacement(t, p.slot);
    if (repl && t.subsUsed < MAX_SUBS) {
      this.substitute(t, p, repl, p.slot, "lesão");
    } else {
      p.onPitch = false;
      p.minuteOut = Math.floor(this.minute);
      this.rec("off", t.side, p);
      this.log({ minute: this.minute, type: "injury", side: t.side, text: `${t.team.shortName} fica com um a menos (sem substituições)` });
    }
  }

  private bestReplacement(t: TeamState, slot: Position): PlayerState | undefined {
    const pool = subOptions(t);
    const options = pool.filter((b) => (slot === "GK") === (b.player.position === "GK"));
    if (!options.length) return undefined;
    // a ordem dos relacionados pesa na escolha (o 1º reserva da lista tem preferência)
    const score = (b: PlayerState) => overallAt(b.player, slot) * energyFactor(b.energy) - pool.indexOf(b) * 0.4;
    return options.reduce((a, b) => (score(b) > score(a) ? b : a));
  }

  private autoSubs(t: TeamState) {
    if (this.minute < 46 || t.subsUsed >= MAX_SUBS) return;
    let windowSubs = 0;
    const candidates = onPitch(t)
      .filter((p) => p.slot !== "GK")
      .sort((a, b) => a.energy + a.rating * 4 - (b.energy + b.rating * 4));
    for (const p of candidates) {
      if (t.subsUsed >= MAX_SUBS || windowSubs >= 2) break;
      const tired = p.energy < (this.minute >= 74 ? 80 : this.minute >= 58 ? 74 : 62);
      const poor = this.minute >= 66 && p.rating < 5.6;
      const booked = this.minute >= 60 && p.yellow === 1 && p.fouls >= 3;
      if (!tired && !poor && !booked) continue;
      const repl = this.bestReplacement(t, p.slot);
      if (!repl) continue;
      const current = overallAt(p.player, p.slot) * energyFactor(p.energy);
      if (overallAt(repl.player, p.slot) * energyFactor(repl.energy) < current - 7) continue;
      const reason = tired ? "cansaço" : booked ? "pendurado" : "baixo rendimento";
      this.substitute(t, p, repl, p.slot, reason);
      windowSubs++;
    }
  }

  private substitute(t: TeamState, out: PlayerState, inn: PlayerState, slot: Position, reason: string) {
    out.onPitch = false;
    out.minuteOut = Math.floor(this.minute);
    inn.onPitch = true;
    inn.slot = slot;
    inn.slotIndex = out.slotIndex;
    inn.minuteIn = Math.floor(this.minute);
    t.subsUsed++;
    this.rec("sub", t.side, inn, { target: out.player.id });
    this.log({
      minute: this.minute,
      type: "sub",
      side: t.side,
      text: `Substituição no ${t.team.shortName}: sai ${out.player.name}, entra ${inn.player.name} (${reason})`,
    });
  }

  private tacticalAdjustments(t: TeamState, opp: TeamState) {
    const diff = t.stats.goals - opp.stats.goals;
    const plan = t.tactics.plan;
    let target = t.initialMentality;
    if (plan) {
      // plano de jogo definido pelo treinador
      const m = this.minute;
      if (diff < 0 && plan.losingFrom !== undefined && m >= plan.losingFrom && plan.losingMentality !== undefined) target = plan.losingMentality;
      else if (diff === 0 && plan.drawingFrom !== undefined && m >= plan.drawingFrom && plan.drawingMentality !== undefined) target = plan.drawingMentality;
      else if (diff > 0 && plan.winningFrom !== undefined && m >= plan.winningFrom && plan.winningMentality !== undefined) target = plan.winningMentality;
    } else {
      if (this.minute < 66) return;
      if (diff < 0) target = Math.min(2, t.initialMentality + (this.minute >= 80 ? 2 : 1));
      else if (diff > 0 && this.minute >= 74) target = Math.max(-2, t.initialMentality - 1);
    }
    if (target !== t.tactics.mentality) {
      t.tactics = { ...t.tactics, mentality: target as Tactics["mentality"] };
      this.log({ minute: this.minute, type: "tactic", side: t.side, text: `${t.team.shortName} muda a postura para ${MENTALITY_LABEL[target]}` });
    }
  }

  // ---------- auxiliares ----------

  private strOf(t: TeamState) {
    return this.str[t.side];
  }

  /** Peso da função tática do jogador para um tipo de lance (1 = neutro). */
  private role(t: TeamState, p: PlayerState, action: RoleAction) {
    const r = p.slotIndex >= 0 ? t.tactics.roles?.[p.slotIndex] : undefined;
    return (r && ROLE_EFFECTS[r]?.[action]) ?? 1;
  }

  private pickPasser(t: TeamState, exclude?: PlayerState) {
    const ps = onPitch(t).filter((p) => p !== exclude);
    const w: Record<string, number> = { GK: 0.5, DEF: 2, MID: 3, ATT: 1.4 };
    return weightedPick(this.rng, ps, (p) => w[LINE_OF[p.slot]] * (0.5 + eff(p, "passing") / 100) * this.role(t, p, "pass"));
  }

  private pickShooter(t: TeamState, lines: string[], exclude?: PlayerState, attr: Parameters<typeof eff>[1] = "shooting", action: RoleAction = "shot") {
    const ps = onPitch(t).filter((p) => p !== exclude && p.slot !== "GK" && lines.includes(LINE_OF[p.slot]));
    const pool = ps.length ? ps : onPitch(t).filter((p) => p !== exclude);
    const w: Record<string, number> = { DEF: 0.35, MID: 1, ATT: 2.6 };
    return weightedPick(this.rng, pool, (p) => (w[LINE_OF[p.slot]] ?? 0.2) * (eff(p, attr) / 70) ** 3 * this.role(t, p, action));
  }

  /** Passes de circulação (recuo, inversão) com risco baixo, que compõem a posse. */
  private safePasses(t: TeamState, n: number) {
    for (let i = 0; i < n; i++) {
      const p = this.pickPasser(t);
      p.passes++;
      t.stats.passes++;
      t.possessionTicks += 0.5;
      if (this.rng() < 0.97) {
        p.passesCompleted++;
        t.stats.passesCompleted++;
      }
    }
  }

  private creditDefensiveAction(def: TeamState, type: "interception" | "tackle") {
    const p = weightedPick(this.rng, onPitch(def).filter((x) => x.slot !== "GK"), (x) =>
      (LINE_OF[x.slot] === "ATT" ? 0.5 + (def.tactics.pressing - 3) * 0.2 : 1.5) * eff(x, "defending") * this.role(def, x, "defend"),
    );
    if (type === "interception") {
      p.interceptions++;
      def.stats.interceptions++;
    } else {
      p.tackles++;
      def.stats.tackles++;
    }
    this.rec(type, def.side, p, { zone: 0.4 });
    p.rating += 0.05;
  }

  private finalizeRatings() {
    const h = this.home.stats.goals;
    const a = this.away.stats.goals;
    for (const [t, conceded, result] of [
      [this.home, a, Math.sign(h - a)],
      [this.away, h, Math.sign(a - h)],
    ] as const) {
      for (const p of t.players) {
        if (!p.started && p.minuteIn < 0) continue;
        if (conceded === 0 && (p.slot === "GK" || LINE_OF[p.slot] === "DEF") && p.started && !p.minuteOut) p.rating += 0.5;
        p.rating += result * 0.2;
        if (p.onPitch) p.minuteOut = null;
      }
    }
  }

  private score(): [number, number] {
    return [this.home.stats.goals, this.away.stats.goals];
  }

  private scoreText() {
    return `${this.home.team.shortName} ${this.home.stats.goals} x ${this.away.stats.goals} ${this.away.team.shortName}`;
  }

  private rec(type: PlayAction["type"], side: Side, actor?: PlayerState, extra: Partial<PlayAction> = {}) {
    this.plays.push({ m: this.minute, type, side, actor: actor?.player.id, ...extra });
  }

  private log(e: MatchEvent) {
    this.events.push({ ...e, minute: Math.floor(e.minute) + Math.round((e.minute % 1) * 100) / 100 });
  }
}

export function simulateDetailed(home: MatchSetup, away: MatchSetup, seed: number, options: MatchOptions = {}): MatchResult {
  return new DetailedMatch(home, away, seed, options).run();
}

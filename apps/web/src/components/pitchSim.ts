import { FORMATIONS, type MatchResult, type PlayAction, type Position, type Side } from "@seja/engine";
import { narrate, type NarrationType } from "./narration";

export const L = 105;
export const W = 68;

export type Vec = { x: number; y: number };
export type SoundName = "whistleShort" | "whistleLong" | "whistleEnd" | "kick" | "goal" | "ooh" | "net";

export interface PlaySource {
  plays: PlayAction[];
  /** Pede mais jogadas ao motor (partida ao vivo). Retorna false quando acabou. */
  advance?: () => boolean;
}

export interface Dot {
  id: string;
  name: string;
  number: number;
  side: Side;
  base: Vec;
  pos: Vec;
  vel: Vec;
  pace: number;
  gk: boolean;
  active: boolean;
  override: Vec | null;
  phase: number;
  leaving?: boolean;
}

interface Seg {
  dur: number;
  to?: Vec;
  arc?: number;
  carry?: boolean;
  owner?: string | null;
  run?: { id: string; to: Vec };
  reset?: boolean;
  flash?: string;
  caption?: string;
  sound?: SoundName;
  onStart?: () => void;
  onEnd?: () => void;
  /** pausa a animação ao fim deste trecho (troca de tempo), até o usuário retomar */
  pauseAfter?: boolean;
}

const BASE_X: Record<Position, number> = { GK: 4, CB: 19, LB: 24, RB: 24, CDM: 34, CM: 42, LM: 48, RM: 48, CAM: 54, LW: 64, RW: 64, ST: 70 };
const SIDE_Y: Partial<Record<Position, number>> = { LB: 9, LM: 10, LW: 12, RB: 59, RM: 58, RW: 56 };

export const HEAT_COLS = 21;
export const HEAT_ROWS = 14;

export function formationBases(formation: string): Vec[] {
  const slots = FORMATIONS[formation] ?? FORMATIONS["4-4-2"];
  const counts: Record<string, number> = {};
  const idx = slots.map((p) => (counts[p] = (counts[p] ?? 0) + 1) - 1);
  return slots.map((p, i) => {
    const side = SIDE_Y[p];
    if (side !== undefined) return { x: BASE_X[p], y: side };
    const spacing = p === "CB" ? 13 : 16;
    return { x: BASE_X[p], y: 34 + (idx[i] - (counts[p] - 1) / 2) * spacing };
  });
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const surname = (n: string) => n;

/** Simulação visual 2D: transforma as jogadas gravadas pelo motor em movimento contínuo. */
export class PitchSim {
  dots = new Map<string, Dot>();
  ball: Vec = { x: L / 2, y: W / 2 };
  ballH = 0;
  owner: string | null = null;
  possSide: Side = "home";
  score: [number, number] = [0, 0];
  pens: [number, number] | null = null;
  minute = 0;
  caption = "";
  flash = "";
  flashLeft = 0;
  playIdx = 0;
  done = false;
  /** avisa (uma vez) que a animação deve pausar porque o tempo mudou (intervalo, prorrogação, pênaltis) */
  pauseRequested = false;
  time = 0;
  energy: Record<string, number> = {};
  subs: { minute: number; side: Side; out: string; in: string }[] = [];
  offsideLine: { x: number; left: number } | null = null;
  /** +1: mandante ataca para a direita. Inverte no intervalo e na prorrogação. */
  dirHome: 1 | -1 = 1;
  sound?: (s: SoundName) => void;
  // mapas de calor e de passes
  heat = new Map<string, Float32Array>();
  passLinks = new Map<string, number>();
  private track: boolean;
  private heatClock = 0;
  private seg: Seg | null = null;
  private segT = 0;
  private segFrom: Vec = { x: 0, y: 0 };
  private resetting = false;
  private gen: Generator<Seg>;
  private lastCross = false;
  private pendingSwap = false;
  private shootoutMode = false;
  private lastPasser: { id: string; side: Side } | null = null;

  constructor(
    private r: MatchResult,
    private source: PlaySource = { plays: r.plays ?? [] },
    opts: { track?: boolean } = {},
  ) {
    this.track = !!opts.track;
    for (const [side, rep] of [
      ["home", r.home],
      ["away", r.away],
    ] as const) {
      const bases = formationBases(rep.tactics.formation);
      rep.players.filter((p) => p.started).forEach((p, i) => this.addDot(side, p.id, bases[i] ?? { x: 40, y: 34 }, true));
    }
    this.gen = this.script();
  }

  get totalPlays() {
    return this.source.plays.length;
  }

  private attacksRight(side: Side) {
    return (side === "home") === (this.dirHome === 1);
  }

  /** Converte entre o referencial do time (ataca para x = 105) e o campo. */
  f(side: Side, v: Vec): Vec {
    return this.attacksRight(side) ? { ...v } : { x: L - v.x, y: W - v.y };
  }

  private addDot(side: Side, id: string, base: Vec, active: boolean) {
    const rep = side === "home" ? this.r.home : this.r.away;
    const p = rep.players.find((x) => x.id === id) ?? this.r.benches?.[side].find((x) => x.id === id);
    if (!p) return;
    this.dots.set(id, {
      id,
      name: surname(p.name),
      number: p.number,
      side,
      base,
      pos: active ? this.kickoffPos(side, base) : { x: L / 2, y: W + 1 },
      vel: { x: 0, y: 0 },
      pace: p.pace,
      gk: base.x < 6,
      active,
      override: null,
      phase: Math.random() * 10,
    });
  }

  private kickoffPos(side: Side, base: Vec): Vec {
    return this.f(side, { x: Math.min(base.x * 0.62, 49), y: base.y });
  }

  private dot(id?: string) {
    return id ? this.dots.get(id) : undefined;
  }

  private opp(side: Side): Side {
    return side === "home" ? "away" : "home";
  }

  private teamName(side: Side) {
    return side === "home" ? this.r.home.shortName : this.r.away.shortName;
  }

  private say(type: NarrationType, player?: string, other?: string, side?: Side) {
    return narrate(type, { player, other, team: side ? this.teamName(side) : undefined });
  }

  private zonePoint(d: Dot, zone: number): Vec {
    const x = clamp(d.base.x * 0.55 + zone * L * 0.6 - 4 + rand(-3, 3), 3, 100);
    const y = clamp(d.base.y * 0.85 + 34 * 0.15 + rand(-4, 4), 3, 65);
    return this.f(d.side, { x, y });
  }

  private travel(d: Dot, dest: Vec, speed = 28, arc = 0): Seg {
    return {
      dur: clamp(dist(this.ball, dest) / speed, 0.25, 1.8),
      to: dest,
      arc,
      owner: null,
      run: { id: d.id, to: dest },
      onEnd: () => {
        this.owner = d.id;
        this.possSide = d.side;
        d.override = null;
        if (this.track && this.lastPasser && this.lastPasser.side === d.side && this.lastPasser.id !== d.id) {
          const key = `${this.lastPasser.id}|${d.id}`;
          this.passLinks.set(key, (this.passLinks.get(key) ?? 0) + 1);
        }
      },
    };
  }

  private carry(d: Dot, dest: Vec, speed = 9): Seg {
    return { dur: clamp(dist(d.pos, dest) / speed, 0.3, 2.5), carry: true, owner: d.id, run: { id: d.id, to: dest }, onEnd: () => (d.override = null) };
  }

  private *reach(d: Dot, dest: Vec, arc = 0): Generator<Seg> {
    if (this.owner === d.id) yield this.carry(d, dest);
    else yield this.travel(d, dest, arc ? 22 : 28, arc);
  }

  private shotSpot(d: Dot, kind?: string): Vec {
    const local =
      kind === "penalty"
        ? { x: 94, y: 34 }
        : kind === "cross" || kind === "corner"
          ? { x: rand(95, 99), y: rand(29, 39) }
          : kind === "longShot"
            ? { x: rand(74, 81), y: rand(20, 48) }
            : kind === "freeKick"
              ? { x: rand(78, 84), y: rand(18, 50) }
              : { x: rand(86, 94), y: rand(24, 44) };
    return this.f(d.side, local);
  }

  private nextPlay(i: number): PlayAction | null {
    const src = this.source;
    while (i >= src.plays.length) {
      if (!src.advance || !src.advance()) {
        if (i < src.plays.length) break;
        return null;
      }
    }
    return src.plays[i] ?? null;
  }

  private *script(): Generator<Seg> {
    for (let i = 0; ; i++) {
      const p = this.nextPlay(i);
      if (!p) break;
      this.playIdx = i;
      if (p.type !== "energy") this.minute = p.m;
      const a = this.dot(p.actor);
      const wasCross = this.lastCross;
      if (p.type !== "energy") this.lastCross = false;
      if (p.type !== "pass") this.lastPasser = null;

      switch (p.type) {
        case "energy":
          Object.assign(this.energy, p.energies);
          break;
        case "kickoff": {
          if (this.pendingSwap) {
            this.dirHome = this.dirHome === 1 ? -1 : 1;
            this.pendingSwap = false;
          }
          yield { ...this.kickoffSeg(p.side, this.say("kickoff", undefined, undefined, p.side)), sound: "whistleShort" };
          break;
        }
        case "halftime": {
          if (p.kind === "shootout") {
            this.shootoutMode = true;
            this.pens = [0, 0];
            yield { dur: 2.5, owner: null, flash: "Disputa de pênaltis!", sound: "whistleLong", pauseAfter: true };
            break;
          }
          this.pendingSwap = true;
          const label = p.kind === "extratime" ? "Prorrogação!" : p.kind === "et-half" ? "Intervalo da prorrogação" : "Intervalo";
          yield { dur: 2.5, owner: null, flash: label, caption: this.say("halftime"), sound: "whistleLong", pauseAfter: true };
          break;
        }
        case "fulltime":
          yield { dur: 2.5, owner: null, flash: "Fim de jogo", caption: this.say("fulltime"), sound: "whistleEnd" };
          break;
        case "pass": {
          if (!a) break;
          yield* this.reach(a, this.zonePoint(a, p.zone ?? 0.4));
          const c = this.say("pass", a.name, undefined, a.side);
          yield { dur: rand(0.15, 0.4), carry: true, owner: a.id, caption: c || undefined };
          this.lastPasser = { id: a.id, side: a.side };
          break;
        }
        case "cross": {
          if (!a) break;
          const local = this.f(a.side, a.pos);
          yield* this.reach(a, this.f(a.side, { x: rand(84, 92), y: local.y < 34 ? rand(4, 9) : rand(59, 64) }));
          yield { dur: 0.3, carry: true, owner: a.id, caption: this.say("cross", a.name, undefined, a.side), sound: "kick" };
          this.lastCross = true;
          this.lastPasser = { id: a.id, side: a.side };
          break;
        }
        case "through": {
          if (!a) break;
          yield* this.reach(a, this.zonePoint(a, 0.62));
          const runner = this.dot(p.target);
          yield { dur: 0.3, carry: true, owner: a.id, caption: this.say("through", a.name, runner?.name, a.side) };
          this.lastPasser = { id: a.id, side: a.side };
          break;
        }
        case "dribble": {
          if (!a) break;
          yield* this.reach(a, this.zonePoint(a, 0.8));
          const marker = this.dot(p.target);
          const local = this.f(a.side, a.pos);
          const ahead = this.f(a.side, { x: Math.min(97, local.x + 7), y: local.y });
          if (marker) marker.override = { ...a.pos };
          yield {
            ...this.carry(a, ahead, 8),
            caption: this.say("dribble", a.name, marker?.name, a.side),
            onEnd: () => {
              a.override = null;
              if (marker) marker.override = null;
            },
          };
          break;
        }
        case "counter": {
          if (!a) break;
          yield* this.reach(a, this.f(a.side, { x: 55, y: rand(20, 48) }));
          yield { ...this.carry(a, this.f(a.side, { x: 84, y: rand(24, 44) }), 13), caption: this.say("counter", a.name, undefined, a.side) };
          break;
        }
        case "shot":
          if (a) yield* this.shotScript(a, p, wasCross);
          break;
        case "shootout":
          if (a) yield* this.shootoutScript(a, p);
          break;
        case "tackle":
        case "interception": {
          if (!a) break;
          const near = { x: this.ball.x + rand(-2, 2), y: this.ball.y + rand(-2, 2) };
          yield { ...this.travel(a, near, 18), caption: this.say(p.type, a.name, undefined, a.side) };
          break;
        }
        case "clearance": {
          if (!a) break;
          yield { ...this.travel(a, { ...this.ball }, 25), caption: this.say("clearance", a.name, undefined, a.side) };
          yield { dur: 0.9, to: this.f(a.side, { x: rand(35, 50), y: rand(10, 58) }), arc: 6, owner: null, sound: "kick" };
          break;
        }
        case "corner": {
          if (!a) break;
          const local = this.f(a.side, this.ball);
          const flag = this.f(a.side, { x: L - 0.5, y: local.y < 34 ? 0.5 : W - 0.5 });
          yield { dur: 0.6, owner: null, caption: this.say("corner", a.name, undefined, a.side) };
          this.ball = { ...flag };
          yield { dur: 1.3, owner: null, run: { id: a.id, to: flag } };
          this.owner = a.id;
          this.lastCross = true;
          break;
        }
        case "foul": {
          if (!a) break;
          yield { dur: 0.9, owner: null, run: { id: a.id, to: { ...this.ball } }, caption: this.say("foul", a.name, undefined, a.side), sound: "whistleShort", onEnd: () => (a.override = null) };
          this.possSide = this.opp(a.side);
          break;
        }
        case "offside": {
          if (!a) break;
          yield* this.reach(a, this.zonePoint(a, 0.85));
          const lastDef = this.dot(p.target);
          const x = lastDef ? lastDef.pos.x : a.pos.x - (this.attacksRight(a.side) ? 1.5 : -1.5);
          this.offsideLine = { x, left: 1.6 };
          yield { dur: 1.2, owner: null, flash: `Impedimento de ${a.name}`, caption: this.say("offside", a.name, undefined, a.side), sound: "whistleShort" };
          this.possSide = this.opp(a.side);
          break;
        }
        case "ref": {
          if (!a) break;
          yield { dur: 1.2, carry: true, owner: this.owner, caption: `${a.name} cai na área… o árbitro manda seguir!`, sound: "ooh" };
          break;
        }
        case "yellow":
          if (a) yield { dur: 1.3, flash: `🟨 ${a.name}`, caption: this.say("yellow", a.name, undefined, a.side) };
          break;
        case "red":
        case "off": {
          if (!a) break;
          yield {
            dur: 1.5,
            owner: this.owner === a.id ? null : this.owner,
            flash: p.type === "red" ? `🟥 ${a.name} expulso` : `🚑 ${a.name} sai lesionado`,
            caption: this.say(p.type === "red" ? "red" : "injury", a.name, undefined, a.side),
            onEnd: () => (a.active = false),
          };
          break;
        }
        case "sub": {
          const out = this.dot(p.target);
          if (!out || !p.actor) break;
          const rep = p.side === "home" ? this.r.home : this.r.away;
          const inRep = rep.players.find((x) => x.id === p.actor) ?? this.r.benches?.[p.side].find((x) => x.id === p.actor);
          const base = inRep?.position === "GK" ? { x: 4, y: 34 } : out.base;
          this.addDot(p.side, p.actor, base, false);
          const inn = this.dots.get(p.actor);
          if (!inn) break;
          this.subs.push({ minute: p.m, side: p.side, out: out.name, in: inn.name });
          this.energy[inn.id] = this.energy[inn.id] ?? 100;
          out.leaving = true;
          out.override = { x: L / 2 + (p.side === "home" ? -3 : 3), y: W + 1.5 };
          yield {
            dur: 2.2,
            flash: `🔁 ${out.name} ⇢ ${inn.name}`,
            caption: this.say("sub", inn.name, out.name, p.side),
            onStart: () => {
              inn.active = true;
              inn.pos = { x: L / 2, y: W + 1 };
            },
            onEnd: () => {
              out.active = false;
              if (this.owner === out.id) this.owner = null;
            },
          };
          break;
        }
      }
    }
    this.done = true;
  }

  private *shotScript(a: Dot, p: PlayAction, wasCross: boolean): Generator<Seg> {
    const kind = p.kind?.split(":")[0];
    const post = p.kind?.endsWith(":post");
    const spot = this.shotSpot(a, kind);
    if (kind === "penalty") {
      this.ball = { ...spot };
      this.owner = a.id;
      a.pos = this.f(a.side, { x: 91, y: 34 });
      yield { dur: 1.2, owner: a.id, flash: "Pênalti!", caption: this.say("penalty", a.name, undefined, a.side), run: { id: a.id, to: this.f(a.side, { x: 92.5, y: 34 }) } };
    } else {
      yield* this.reach(a, spot, wasCross ? 6 : 0);
    }
    const gk = [...this.dots.values()].find((d) => d.active && d.gk && d.side !== a.side);
    const aimY = rand(30.8, 37.2);
    const big = (p.xg ?? 0) >= 0.2;
    const shotCaption = this.say(big ? "bigChance" : "shot", a.name, undefined, a.side);
    if (p.outcome === "goal") {
      const to = this.f(a.side, { x: 106.5, y: aimY });
      yield { dur: clamp(dist(this.ball, to) / 40, 0.2, 0.8), to, arc: kind === "freeKick" ? 2 : 0.6, owner: null, caption: shotCaption, sound: "kick" };
      if (p.score) this.score = p.score;
      yield { dur: 2.8, owner: null, flash: `GOOOL! ${a.name}`, caption: this.say("goal", a.name, undefined, a.side), sound: "goal" };
      yield this.kickoffSeg(this.opp(a.side), "Bola no centro");
    } else if (p.outcome === "saved" && gk) {
      const to = this.f(a.side, { x: 103.5, y: aimY });
      gk.override = to;
      yield { dur: clamp(dist(this.ball, to) / 38, 0.2, 0.8), to, owner: null, caption: `${shotCaption} ${this.say("save", gk.name, a.name)}`, sound: "kick" };
      this.owner = gk.id;
      this.possSide = gk.side;
      this.sound?.("ooh");
      yield { dur: 0.6, carry: true, owner: gk.id, onEnd: () => (gk.override = null) };
    } else if (p.outcome === "miss") {
      const local = post ? { x: 105, y: Math.random() < 0.5 ? 30.4 : 37.6 } : { x: 108, y: Math.random() < 0.5 ? rand(26, 29.5) : rand(38.5, 42) };
      yield { dur: 0.6, to: this.f(a.side, local), arc: post ? 0.4 : Math.random() < 0.4 ? 3 : 0.5, owner: null, caption: `${shotCaption} ${this.say(post ? "woodwork" : "miss", a.name)}`, sound: "kick" };
      this.sound?.("ooh");
      if (post) yield { dur: 0.5, to: this.f(a.side, { x: 96, y: rand(20, 48) }), owner: null, flash: "Na trave!" };
      yield { dur: 0.9, owner: null, onStart: () => gk && (this.ball = this.f(gk.side, { x: 5.5, y: 34 })) };
      if (gk) {
        this.owner = gk.id;
        this.possSide = gk.side;
      }
    } else {
      const local = this.f(a.side, spot);
      const to = this.f(a.side, { x: Math.min(local.x + 4, 101), y: local.y + rand(-3, 3) });
      yield { dur: 0.3, to, owner: null, caption: `${shotCaption} ${this.say("blocked", a.name)}`, sound: "kick" };
    }
  }

  private *shootoutScript(a: Dot, p: PlayAction): Generator<Seg> {
    // todas as cobranças no gol da direita; quem bate entra no ponto, goleiro adversário na linha
    const right = (v: Vec): Vec => ({ ...v });
    const gk = this.dot(p.target);
    for (const d of this.dots.values()) {
      if (!d.active) continue;
      if (d === a) d.override = right({ x: 92, y: 34 });
      else if (d === gk) d.override = right({ x: 104, y: 34 });
      else d.override = { x: L / 2 + (d.side === "home" ? -4 : 4) + rand(-2, 2), y: W / 2 + rand(-6, 6) };
    }
    this.ball = right({ x: 94, y: 34 });
    this.owner = null;
    yield { dur: 1.6, owner: null, caption: `${a.name} vai para a cobrança` };
    const aimY = rand(30.8, 37.2);
    if (p.outcome === "goal") {
      yield { dur: 0.35, to: right({ x: 106.5, y: aimY }), owner: null, sound: "kick" };
      if (p.score) this.pens = p.score;
      yield { dur: 1.3, owner: null, flash: `⚽ ${a.name}`, caption: this.say("shootoutGoal", a.name), sound: "net" };
    } else if (p.outcome === "saved") {
      if (gk) gk.override = right({ x: 104.5, y: aimY });
      yield { dur: 0.35, to: right({ x: 104.5, y: aimY }), owner: null, sound: "kick" };
      if (p.score) this.pens = p.score;
      yield { dur: 1.3, owner: null, flash: `🧤 ${gk?.name ?? "Defesa"}!`, caption: this.say("shootoutMiss", a.name, gk?.name), sound: "ooh" };
    } else {
      yield { dur: 0.4, to: right({ x: 108, y: Math.random() < 0.5 ? 27 : 41 }), arc: 2, owner: null, sound: "kick" };
      if (p.score) this.pens = p.score;
      yield { dur: 1.3, owner: null, flash: "Para fora!", caption: this.say("shootoutMiss", a.name), sound: "ooh" };
    }
  }

  private kickoffSeg(side: Side, caption: string): Seg {
    return {
      dur: 2,
      reset: true,
      owner: null,
      caption,
      onStart: () => {
        this.ball = { x: L / 2, y: W / 2 };
        this.ballH = 0;
        this.possSide = side;
        for (const d of this.dots.values()) d.override = null;
      },
      onEnd: () => {
        const st = [...this.dots.values()].filter((d) => d.active && d.side === side).sort((a, b) => b.base.x - a.base.x)[0];
        if (st) {
          st.pos = { x: L / 2 + (this.attacksRight(side) ? -0.8 : 0.8), y: W / 2 };
          this.owner = st.id;
        }
      },
    };
  }

  step(dt: number) {
    if (this.done && (!this.seg || this.segT >= this.seg.dur)) return;
    this.time += dt;
    this.flashLeft = Math.max(0, this.flashLeft - dt);
    if (this.offsideLine) {
      this.offsideLine.left -= dt;
      if (this.offsideLine.left <= 0) this.offsideLine = null;
    }

    if (!this.seg || this.segT >= this.seg.dur) {
      if (this.seg?.pauseAfter) {
        // já mostrou o aviso de troca de tempo; fica parado aqui até o usuário retomar
        this.seg.pauseAfter = false;
        this.pauseRequested = true;
        return;
      }
      this.seg?.onEnd?.();
      const n = this.gen.next();
      if (n.done) {
        this.done = true;
        this.seg = null;
        return;
      }
      this.seg = n.value;
      this.segT = 0;
      this.seg.onStart?.();
      this.segFrom = { ...this.ball };
      if (this.seg.owner !== undefined) this.owner = this.seg.owner;
      if (this.seg.run) {
        const d = this.dots.get(this.seg.run.id);
        if (d) d.override = this.seg.run.to;
      }
      this.resetting = !!this.seg.reset;
      if (this.seg.caption) this.caption = this.seg.caption;
      if (this.seg.flash) {
        this.flash = this.seg.flash;
        this.flashLeft = this.seg.dur;
        if (!this.seg.caption) this.caption = this.seg.flash;
      }
      if (this.seg.sound) this.sound?.(this.seg.sound);
    }
    this.segT += dt;
    const seg = this.seg!;
    const k = clamp(this.segT / seg.dur, 0, 1);

    if (seg.to) {
      const e = seg.arc ? k : ease(k);
      this.ball = { x: this.segFrom.x + (seg.to.x - this.segFrom.x) * e, y: this.segFrom.y + (seg.to.y - this.segFrom.y) * e };
      this.ballH = (seg.arc ?? 0) * Math.sin(Math.PI * k);
    } else if (this.owner) {
      const o = this.dots.get(this.owner);
      if (o) {
        const dir = this.attacksRight(o.side) ? 1 : -1;
        const sp = Math.hypot(o.vel.x, o.vel.y);
        const off = sp > 0.5 ? { x: (o.vel.x / sp) * 0.9, y: (o.vel.y / sp) * 0.9 } : { x: 0.8 * dir, y: 0 };
        this.ball = { x: o.pos.x + off.x, y: o.pos.y + off.y };
      }
      this.ballH = 0;
    } else {
      this.ballH = 0;
    }

    this.movePlayers(dt);

    if (this.track && !this.shootoutMode) {
      this.heatClock += dt;
      if (this.heatClock >= 0.25) {
        this.heatClock = 0;
        for (const d of this.dots.values()) {
          if (!d.active || d.leaving) continue;
          // mapa no referencial do time (sempre atacando para a direita)
          const local = this.f(d.side, d.pos);
          const cx = clamp(Math.floor((local.x / L) * HEAT_COLS), 0, HEAT_COLS - 1);
          const cy = clamp(Math.floor((local.y / W) * HEAT_ROWS), 0, HEAT_ROWS - 1);
          let grid = this.heat.get(d.id);
          if (!grid) this.heat.set(d.id, (grid = new Float32Array(HEAT_COLS * HEAT_ROWS)));
          grid[cy * HEAT_COLS + cx]++;
        }
      }
    }
  }

  private movePlayers(dt: number) {
    const active = [...this.dots.values()].filter((d) => d.active);
    const defending = active.filter((d) => d.side !== this.possSide && !d.gk && !d.override);
    const pressers = this.resetting || this.shootoutMode ? [] : defending.sort((a, b) => dist(a.pos, this.ball) - dist(b.pos, this.ball)).slice(0, 2);

    for (const d of active) {
      let t: Vec;
      if (this.resetting) t = this.kickoffPos(d.side, d.base);
      else if (d.override) t = d.override;
      else if (d.id === this.owner) t = { ...d.pos };
      else if (pressers[0] === d || pressers[1] === d) {
        const goal = this.f(d.side, { x: 0, y: 34 });
        const k = pressers[0] === d ? null : 0.25;
        if (k === null) {
          const v = { x: goal.x - this.ball.x, y: goal.y - this.ball.y };
          const n = Math.hypot(v.x, v.y) || 1;
          t = { x: this.ball.x + (v.x / n) * 1.8, y: this.ball.y + (v.y / n) * 1.8 };
        } else t = { x: this.ball.x + (goal.x - this.ball.x) * k, y: this.ball.y + (goal.y - this.ball.y) * k };
      } else t = this.shapeTarget(d);

      const dx = t.x - d.pos.x;
      const dy = t.y - d.pos.y;
      const dd = Math.hypot(dx, dy);
      const energy = this.energy[d.id] ?? 100;
      const max = (6 + d.pace * 0.065) * (0.62 + 0.38 * Math.min(1, energy / 85));
      const want = Math.min(max, dd * 2);
      const vx = dd > 0.01 ? (dx / dd) * want : 0;
      const vy = dd > 0.01 ? (dy / dd) * want : 0;
      const blend = Math.min(1, dt * 5);
      d.vel.x += (vx - d.vel.x) * blend;
      d.vel.y += (vy - d.vel.y) * blend;
    }

    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i];
        const b = active[j];
        const dx = b.pos.x - a.pos.x;
        const dy = b.pos.y - a.pos.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 3.2 && d2 > 0.0001) {
          const f = ((3.2 - d2) / 3.2) * 4 * dt;
          a.pos.x -= dx * f;
          a.pos.y -= dy * f;
          b.pos.x += dx * f;
          b.pos.y += dy * f;
        }
      }
    }

    for (const d of active) {
      d.pos.x = clamp(d.pos.x + d.vel.x * dt, -1, L + 1);
      d.pos.y = clamp(d.pos.y + d.vel.y * dt, -1, W + 1.5);
    }
  }

  private shapeTarget(d: Dot): Vec {
    const tactics = d.side === "home" ? this.r.home.tactics : this.r.away.tactics;
    const lb = this.f(d.side, this.ball);
    const wobble = Math.sin(this.time * 0.6 + d.phase) * 1.2;
    let local: Vec;
    if (d.gk) {
      const inPoss = d.side === this.possSide;
      local = { x: inPoss ? clamp(4 + lb.x * 0.12, 4, 18) : clamp(2.5 + lb.x * 0.05, 2.5, 8), y: 34 + (lb.y - 34) * 0.25 };
    } else if (d.side === this.possSide) {
      local = { x: d.base.x * 0.75 + lb.x * 0.42 - 6 + wobble, y: d.base.y * 0.8 + lb.y * 0.2 + wobble * 0.6 };
    } else {
      const line = tactics.defensiveLine === "high" ? 5 : tactics.defensiveLine === "low" ? -6 : 0;
      local = { x: d.base.x * 0.6 + lb.x * 0.32 + line - 3 + wobble * 0.5, y: d.base.y * 0.65 + lb.y * 0.35 };
    }
    local.x = clamp(local.x, 1.5, 100);
    local.y = clamp(local.y, 2, 66);
    return this.f(d.side, local);
  }

  /** Avança rapidamente (sem desenhar) até a jogada de índice `target`. */
  fastForward(target: number) {
    let guard = 0;
    while (this.playIdx < target && !this.done && guard++ < 400000) this.step(0.05);
    for (const d of this.dots.values()) if (d.active && !d.override) d.pos = this.shapeTarget(d);
  }

  /** Índice da próxima finalização perigosa, gol ou expulsão. */
  nextHighlight(): number {
    const plays = this.source.plays;
    return plays.findIndex(
      (p, i) => i > this.playIdx && ((p.type === "shot" && (p.outcome === "goal" || (p.xg ?? 0) >= 0.12)) || p.type === "red" || p.type === "shootout"),
    );
  }

  /** Roda a partida inteira sem desenhar, para gerar mapas de calor e de passes. */
  static computeMaps(r: MatchResult) {
    const sim = new PitchSim(r, { plays: r.plays ?? [] }, { track: true });
    let guard = 0;
    while (!sim.done && guard++ < 600000) sim.step(0.05);
    return { heat: sim.heat, passLinks: sim.passLinks };
  }
}

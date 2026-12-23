import { roundRobin } from "../league";
import { addDays, daysBetween, maxDate, spreadDates } from "./dates";
import { assignRounds, swissPairing } from "./swiss";
import type { CompDef, CompState, EntrantRef, Fixture, PhaseState, Row, Tie, WorldCareer } from "./types";
import type { Rng } from "../rng";

export const emptyRow = (id: string): Row => ({ id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: "" });

export function sortRows(rows: Row[]): Row[] {
  return [...rows].sort((a, b) => b.pts - a.pts || b.w - a.w || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || a.id.localeCompare(b.id));
}

export function newCompState(def: CompDef, year: number): CompState {
  return {
    id: def.id,
    year,
    def,
    phase: 0,
    phases: def.phases.map(() => ({ started: false, done: false, clubs: [] })),
    done: false,
    stats: {},
  };
}

/** Classificados de uma fase, na ordem de "cabeça de chave". */
export function qualifiers(comp: CompState, phaseIdx: number): string[] | null {
  const ph = comp.phases[phaseIdx];
  const def = comp.def.phases[phaseIdx];
  if (!ph?.done) return null;
  if (def.type === "league") return sortRows(ph.table ?? []).slice(0, def.advance ?? ph.clubs.length).map((r) => r.id);
  if (def.type === "swiss") return sortRows(ph.table ?? []).slice(0, def.advanceDirect).map((r) => r.id);
  if (def.type === "groups") {
    const out: string[] = [];
    for (let rank = 0; rank < def.advance; rank++) for (const g of ph.groups ?? []) {
      const id = sortRows(g.table)[rank]?.id;
      if (id) out.push(id);
    }
    return out;
  }
  return (ph.ties ?? []).map((t) => t.winner!).filter(Boolean);
}

/** Resolve uma vaga. Referências com `pick` consomem os classificados em ordem (cursor). */
function resolveRef(c: WorldCareer, ref: EntrantRef, cursors: Map<string, number>): string | null | undefined {
  if (typeof ref === "string") return ref;
  const comp = c.comps.find((x) => x.id === ref.comp);
  if (!comp) return null;
  const ph = comp.phases[ref.phase];
  const def = comp.def.phases[ref.phase];
  if (!ph?.done) return undefined;
  const key = `${ref.comp}:${ref.phase}:${ref.rank ?? ""}:${ref.pick ?? ""}`;
  let list: string[] = [];
  if (ref.rank !== undefined) {
    if (def.type === "league" || def.type === "swiss") list = [sortRows(ph.table ?? [])[ref.rank - 1]?.id].filter(Boolean);
    else if (def.type === "groups") list = (ph.groups ?? []).map((g) => sortRows(g.table)[ref.rank! - 1]?.id).filter(Boolean);
  } else if (ref.pick === "losers") {
    list = (ph.ties ?? []).filter((t) => t.b && t.winner).map((t) => (t.winner === t.a ? t.b! : t.a));
  } else {
    list = qualifiers(comp, ref.phase) ?? [];
  }
  const i = cursors.get(key) ?? 0;
  cursors.set(key, i + 1);
  return list[i] ?? null;
}

function resolveAll(c: WorldCareer, refs: EntrantRef[], cursors: Map<string, number>): string[] | null {
  const out: string[] = [];
  for (const r of refs) {
    const id = resolveRef(c, r, cursors);
    if (id === undefined) return null;
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

let fixtureSeq = 0;
const fid = (comp: string, phase: number) => `${comp}-${phase}-${Date.now().toString(36)}-${(fixtureSeq++).toString(36)}`;

/** Inicia uma fase: resolve participantes, sorteia confrontos e marca as datas. Retorna false se ainda não dá. */
export function startPhase(c: WorldCareer, comp: CompState, idx: number, rng: Rng, countryOf: (id: string) => string | undefined = () => undefined): boolean {
  const def = comp.def.phases[idx];
  const ph = comp.phases[idx];
  if (ph.started) return true;
  if (idx > 0 && !comp.phases[idx - 1].done) return false;
  const cursors = new Map<string, number>();
  const start = maxDate(def.window[0], addDays(c.date, 1));
  const end = maxDate(def.window[1], start);
  const fixtures: Fixture[] = [];

  if (def.type === "league") {
    const clubs = resolveAll(c, def.clubs, cursors);
    if (!clubs) return false;
    const rounds = roundRobin(shuffle(clubs, rng), def.double);
    const dates = spreadDates(rounds.length, start, end, def.days);
    rounds.forEach((r, ri) => r.forEach(([h, a]) => fixtures.push({ id: fid(comp.id, idx), comp: comp.id, phase: idx, round: ri + 1, date: dates[ri], home: h, away: a })));
    ph.clubs = clubs;
    ph.table = clubs.map(emptyRow);
  } else if (def.type === "swiss") {
    const clubs = resolveAll(c, def.clubs, cursors);
    if (!clubs) return false;
    const games = swissPairing(clubs, def.gamesPerClub, countryOf, rng);
    const round = assignRounds(games, rng);
    const dates = spreadDates(Math.max(...round) + 1, start, end, def.days);
    games.forEach(([h, a], i) => fixtures.push({ id: fid(comp.id, idx), comp: comp.id, phase: idx, round: round[i] + 1, date: dates[round[i]], home: h, away: a }));
    ph.clubs = clubs;
    ph.table = clubs.map(emptyRow);
  } else if (def.type === "groups") {
    const groups: { name: string; clubs: string[]; table: Row[] }[] = [];
    for (const g of def.groups) {
      const clubs = resolveAll(c, g.clubs, cursors);
      if (!clubs) return false;
      groups.push({ name: g.name, clubs, table: clubs.map(emptyRow) });
    }
    const maxRounds = Math.max(...groups.map((g) => (g.clubs.length - 1 + (g.clubs.length % 2)) * (def.double ? 2 : 1)));
    const dates = spreadDates(maxRounds, start, end, def.days);
    groups.forEach((g, gi) =>
      roundRobin(g.clubs, def.double).forEach((r, ri) =>
        r.forEach(([h, a]) => fixtures.push({ id: fid(comp.id, idx), comp: comp.id, phase: idx, group: gi, round: ri + 1, date: dates[ri], home: h, away: a })),
      ),
    );
    ph.groups = groups;
    ph.clubs = groups.flatMap((g) => g.clubs);
  } else {
    let pairs: [string, string | null][];
    if (def.fixedTies?.length) {
      pairs = [];
      for (const [x, y] of def.fixedTies) {
        const a = resolveRef(c, x, cursors);
        const b = resolveRef(c, y, cursors);
        if (a === undefined || b === undefined) return false;
        if (a || b) pairs.push([(a ?? b)!, a && b ? b : null]);
      }
    } else {
      const prev = def.fromPrevious === false || idx === 0 ? [] : qualifiers(comp, idx - 1);
      if (prev === null) return false;
      const direct = resolveAll(c, def.entrants ?? [], cursors);
      if (!direct) return false;
      const prevDef = idx > 0 ? comp.def.phases[idx - 1] : undefined;
      const merged = def.seedEntrants ? [...direct, ...prev.filter((x) => !direct.includes(x))] : [...prev, ...direct.filter((x) => !prev.includes(x))];
      pairs = pairUp(merged, def.seedEntrants || prevDef?.type === "groups" ? "seeded" : "random", rng);
    }
    const ties: Tie[] = pairs.map(([a, b]) => ({ a, b, fixtures: [], winner: b ? undefined : a }));
    const d1 = spreadDates(1, start, end, def.days)[0];
    const d2 = def.legs === 2 ? spreadDates(1, addDays(d1, 6), maxDate(end, addDays(d1, 8)), def.days)[0] : d1;
    ties.forEach((t, ti) => {
      if (!t.b) return;
      if (def.legs === 2) {
        // jogo de ida na casa do pior cabeça de chave
        const f1: Fixture = { id: fid(comp.id, idx), comp: comp.id, phase: idx, tie: ti, leg: 1, round: 1, date: d1, home: t.b, away: t.a };
        const f2: Fixture = { id: fid(comp.id, idx), comp: comp.id, phase: idx, tie: ti, leg: 2, round: 2, date: d2, home: t.a, away: t.b };
        fixtures.push(f1, f2);
        t.fixtures = [f1.id, f2.id];
      } else {
        const f: Fixture = { id: fid(comp.id, idx), comp: comp.id, phase: idx, tie: ti, leg: 0, round: 1, date: d1, home: t.a, away: t.b };
        fixtures.push(f);
        t.fixtures = [f.id];
      }
    });
    ph.ties = ties;
    ph.clubs = pairs.flatMap(([a, b]) => (b ? [a, b] : [a]));
  }

  ph.started = true;
  scheduleWithRest(c, fixtures, start);
  c.fixtures.push(...fixtures);
  if (!fixtures.length) finishPhase(c, comp, idx);
  return true;
}

/** Dias mínimos de descanso entre dois jogos do mesmo clube (jogo no dia 1 → próximo a partir do dia 4). */
export const REST_DAYS = 2;

function clubDateIndex(c: WorldCareer, from: string) {
  const idx = new Map<string, string[]>();
  for (const f of c.fixtures) {
    if (f.date < from) continue;
    for (const club of [f.home, f.away]) (idx.get(club) ?? idx.set(club, []).get(club)!).push(f.date);
  }
  return idx;
}

/**
 * Ajusta as datas para que nenhum clube jogue com menos de REST_DAYS de descanso.
 * Jogos de pontos corridos podem ser antecipados ou adiados; mata-mata só é adiado,
 * e o jogo de volta fica sempre depois da ida.
 */
export function scheduleWithRest(c: WorldCareer, fixtures: Fixture[], minDate: string) {
  const idx = clubDateIndex(c, addDays(minDate, -REST_DAYS - 1));
  const legDate = new Map<string, string>();
  const ok = (f: Fixture, d: string) =>
    [f.home, f.away].every((club) => !(idx.get(club) ?? []).some((x) => Math.abs(daysBetween(x, d)) <= REST_DAYS));
  for (const f of fixtures) {
    const knockout = f.tie !== undefined;
    let floor = minDate;
    if (knockout && f.leg === 2) {
      const first = legDate.get(`${f.phase}:${f.tie}`);
      if (first) floor = maxDate(floor, addDays(first, REST_DAYS + 1));
    }
    let date = "";
    for (let k = 0; k <= 150 && !date; k++) {
      const fwd = addDays(maxDate(f.date, floor), k);
      if (ok(f, fwd)) {
        date = fwd;
        break;
      }
      const back = addDays(f.date, -k);
      if (!knockout && k > 0 && back >= floor && ok(f, back)) {
        date = back;
        break;
      }
    }
    if (!date) {
      // sem data livre: escolhe a que menos encosta em outros jogos
      const conflicts = (d: string) =>
        [f.home, f.away].reduce((n, club) => n + (idx.get(club) ?? []).filter((x) => Math.abs(daysBetween(x, d)) <= REST_DAYS).length, 0);
      date = maxDate(f.date, floor);
      for (let k = 1; k <= 60; k++) {
        const d = addDays(maxDate(f.date, floor), k);
        if (conflicts(d) < conflicts(date)) date = d;
      }
    }
    f.date = date;
    if (knockout && f.leg === 1) legDate.set(`${f.phase}:${f.tie}`, date);
    for (const club of [f.home, f.away]) (idx.get(club) ?? idx.set(club, []).get(club)!).push(date);
  }
}

/** Corrige um calendário já criado (carreiras salvas antes do agendador). */
export function rescheduleAll(c: WorldCareer) {
  const pending = c.fixtures.filter((f) => !f.s).sort((a, b) => a.date.localeCompare(b.date));
  const done = new Set(pending.map((f) => f.id));
  const keep = c.fixtures.filter((f) => !done.has(f.id));
  const saved = c.fixtures;
  c.fixtures = keep;
  // a ida (se ainda pendente) é remarcada antes da volta, mantendo a ordem
  scheduleWithRest(c, pending.sort((a, b) => (a.leg ?? 0) - (b.leg ?? 0) || a.date.localeCompare(b.date)), addDays(c.date, 0));
  c.fixtures = saved;
}

function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Monta os confrontos. "seeded": melhores contra piores (1º de grupo x 2º); com número ímpar, o melhor folga. */
function pairUp(ids: string[], mode: "seeded" | "random", rng: Rng): [string, string | null][] {
  const list = mode === "random" ? shuffle(ids, rng) : ids;
  const pairs: [string, string | null][] = [];
  let pool = [...list];
  // com número ímpar, o mais bem colocado folga
  if (pool.length % 2 === 1) pairs.push([pool.shift()!, null]);
  if (mode === "seeded") {
    const half = Math.floor(pool.length / 2);
    const top = pool.slice(0, half);
    const bottom = shuffle(pool.slice(half), rng);
    top.forEach((t, i) => pairs.push([t, bottom[i] ?? null]));
  } else {
    pool = shuffle(pool, rng);
    for (let i = 0; i < pool.length; i += 2) pairs.push([pool[i], pool[i + 1] ?? null]);
  }
  return pairs;
}

function applyRow(row: Row, gf: number, ga: number) {
  row.p++;
  row.gf += gf;
  row.ga += ga;
  if (gf > ga) {
    row.w++;
    row.pts += 3;
  } else if (gf === ga) {
    row.d++;
    row.pts++;
  } else row.l++;
  row.form = (row.form + (gf > ga ? "W" : gf === ga ? "D" : "L")).slice(-5);
}

/** Registra o placar de um jogo na fase correspondente e encerra a fase quando todos acabam. */
export function applyFixture(c: WorldCareer, f: Fixture, winnerSide: "home" | "away" | null) {
  const comp = c.comps.find((x) => x.id === f.comp)!;
  const ph = comp.phases[f.phase];
  const s = f.s!;
  if (ph.table) {
    applyRow(ph.table.find((r) => r.id === f.home)!, s.h, s.a);
    applyRow(ph.table.find((r) => r.id === f.away)!, s.a, s.h);
  } else if (ph.groups && f.group !== undefined) {
    const g = ph.groups[f.group];
    applyRow(g.table.find((r) => r.id === f.home)!, s.h, s.a);
    applyRow(g.table.find((r) => r.id === f.away)!, s.a, s.h);
  } else if (ph.ties && f.tie !== undefined) {
    const t = ph.ties[f.tie];
    const legs = t.fixtures.map((id) => c.fixtures.find((x) => x.id === id)!);
    if (legs.every((l) => l.s)) {
      const agg: [number, number] = [0, 0];
      for (const l of legs) {
        agg[0] += l.home === t.a ? l.s!.h : l.s!.a;
        agg[1] += l.home === t.a ? l.s!.a : l.s!.h;
      }
      t.agg = agg;
      const last = legs[legs.length - 1];
      if (last.s?.ph !== undefined) t.pens = last.home === t.a ? [last.s.ph, last.s.pa!] : [last.s.pa!, last.s.ph];
      const w = winnerSide ?? (agg[0] > agg[1] ? "home" : agg[1] > agg[0] ? "away" : "home");
      t.winner = agg[0] !== agg[1] ? (agg[0] > agg[1] ? t.a : t.b!) : w === "home" ? last.home : last.away;
    }
  }
  const pending = c.fixtures.some((x) => x.comp === f.comp && x.phase === f.phase && !x.s);
  if (!pending) finishPhase(c, comp, f.phase);
}

function finishPhase(c: WorldCareer, comp: CompState, idx: number) {
  const ph = comp.phases[idx];
  ph.done = true;
  if (idx === comp.def.phases.length - 1) {
    comp.done = true;
    const def = comp.def.phases[idx];
    if (def.type === "knockout") {
      const t = ph.ties?.[ph.ties.length - 1];
      comp.champion = t?.winner;
      comp.runnerUp = t ? (t.winner === t.a ? t.b ?? undefined : t.a) : undefined;
    } else if (def.type === "league") {
      const sorted = sortRows(ph.table ?? []);
      comp.champion = sorted[0]?.id;
      comp.runnerUp = sorted[1]?.id;
    } else {
      comp.champion = sortRows(ph.groups?.[0]?.table ?? [])[0]?.id;
    }
  } else comp.phase = idx + 1;
}

/** Informações do confronto para montar as opções da partida (mata-mata, agregado, prorrogação). */
export function knockoutContext(c: WorldCareer, f: Fixture): { knockout: boolean; aggregate?: [number, number]; extraTime?: boolean } {
  const comp = c.comps.find((x) => x.id === f.comp);
  const def = comp?.def.phases[f.phase];
  if (!comp || def?.type !== "knockout" || f.tie === undefined) return { knockout: false };
  const isFinal = f.phase === comp.def.phases.length - 1;
  if (def.legs === 1) return { knockout: true, extraTime: isFinal };
  if (f.leg === 1) return { knockout: false };
  const t = comp.phases[f.phase].ties![f.tie];
  const first = c.fixtures.find((x) => x.id === t.fixtures[0]);
  if (!first?.s) return { knockout: true, extraTime: false };
  // agregado do jogo de ida na ótica do mandante da volta
  return { knockout: true, extraTime: false, aggregate: [first.s.a, first.s.h] };
}

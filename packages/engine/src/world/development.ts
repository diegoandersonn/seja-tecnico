import { overall } from "../ratings";
import type { Attributes, MatchResult, MatchSetup, Player, TeamData } from "../types";
import type { WorldCareer } from "./types";

/** Idade numa data, pela data de nascimento. */
export function ageOn(birthDate: string, date: string): number {
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [y, m, d] = date.split("-").map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

/** Crescimento anual em direção ao potencial (fração da distância), pela idade. */
function growthRate(age: number) {
  if (age <= 19) return 0.32;
  if (age <= 21) return 0.27;
  if (age <= 23) return 0.2;
  if (age <= 25) return 0.14;
  if (age <= 27) return 0.08;
  return 0;
}

/** Queda anual de overall pela idade (antes da durabilidade individual). */
function yearlyDecline(age: number) {
  if (age <= 28) return 0;
  if (age <= 30) return 0.5;
  if (age <= 32) return 1;
  if (age <= 34) return 1.8;
  return 3;
}

const KEYS: (keyof Attributes)[] = ["pace", "shooting", "passing", "dribbling", "defending", "physical", "heading", "longShots", "vision"];

const potentialHeadroom = (age: number) => (age <= 19 ? 8 : age <= 21 ? 6 : age <= 23 ? 4 : age <= 25 ? 2 : 0);

/** Cria a faixa de projeção individual; o teto não é exibido como certeza ao técnico. */
function ensurePotentialProfile(c: WorldCareer, p: Player) {
  c.potentialProfiles ??= {};
  const existing = c.potentialProfiles[p.id];
  if (existing) return existing;
  const estimate = Math.max(p.potential ?? overall(p), overall(p));
  const hash = [...p.id].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 17);
  const factor = 0.5 + (hash % 51) / 100;
  return (c.potentialProfiles[p.id] = {
    ceiling: Math.min(94, estimate + Math.round(potentialHeadroom(p.age ?? 26) * factor)),
    months: 0,
    minutes: 0,
    games: 0,
    ratingTotal: 0,
  });
}

/** Inicializa as projeções para que a faixa de potencial já exista no começo da carreira. */
export function initializePotentialProfiles(c: WorldCareer) {
  for (const team of Object.values(c.squads)) for (const p of team.players) ensurePotentialProfile(c, p);
}

/** Sobe ou desce 1 ponto nos atributos que compõem o overall. Em declínio, físico e velocidade caem mais. */
function shiftAttributes(p: Player, dir: 1 | -1): Player {
  const a = { ...p.attributes };
  const cap = (v: number) => Math.max(15, Math.min(97, v));
  if (p.position === "GK") {
    a.goalkeeping = cap(a.goalkeeping + dir);
    a.passing = cap(a.passing + dir);
    if (dir < 0) a.physical = cap(a.physical - 1);
  } else {
    for (const k of KEYS) if (a[k] !== undefined) a[k] = cap(a[k]! + dir);
    if (dir < 0) {
      a.pace = cap(a.pace - 1);
      a.stamina = cap(a.stamina - 1);
    } else if (a.stamina < 80) a.stamina = cap(a.stamina + 1);
  }
  return { ...p, attributes: a };
}

/** Registra minutos, jogos, notas e forma dos jogadores depois de uma partida. */
export function trackPerformance(c: WorldCareer, r: MatchResult) {
  c.month ??= {};
  c.form ??= {};
  for (const rep of [r.home, r.away]) {
    for (const p of rep.players) {
      const minutes = (p.minuteOut ?? 90) - Math.max(0, p.minuteIn);
      const m = (c.month[p.id] ??= [0, 0, 0]);
      m[0] += minutes;
      m[1]++;
      m[2] += p.rating;
      // forma: média móvel da nota em relação a uma atuação "normal" (6,6)
      const f = c.form[p.id] ?? 0;
      c.form[p.id] = Math.max(-2, Math.min(2, Math.round((f * 0.7 + (p.rating - 6.6) * 0.6) * 100) / 100));
    }
  }
}

/**
 * Evolução mensal de um jogador:
 * crescimento rumo ao potencial (mais rápido para jovens e para quem joga),
 * declínio pela idade (ajustado pela durabilidade) e desempenho no mês (nota média).
 */
function monthlyDelta(c: WorldCareer, p: Player, rnd: () => number) {
  const ovr = overall(p);
  const age = p.age ?? 26;
  const stats = c.month?.[p.id];
  const share = stats ? Math.min(1, stats[0] / (90 * 4)) : 0;
  const pot = Math.max(p.potential ?? ovr, ovr);
  const growth = ovr < pot ? ((pot - ovr) * growthRate(age) * (0.45 + share)) / 12 : 0;
  const decline = (yearlyDecline(age) * (p.durability ?? 1)) / 12;
  const perf = stats && stats[1] >= 2 ? Math.max(-0.35, Math.min(0.35, (stats[2] / stats[1] - 6.6) * 0.25)) : 0;
  const delta = growth - decline + perf + (rnd() - 0.5) * 0.2;
  // acima do potencial, só o desempenho segura o nível (não sobe além de +1)
  return ovr >= pot + 1 ? Math.min(0, delta) : delta;
}

/** Revisa a projeção semestral de jovens com minutos e desempenho consistentes. */
function reviewPotential(c: WorldCareer, p: Player, stats: [number, number, number] | undefined, rnd: () => number) {
  const profile = ensurePotentialProfile(c, p);
  profile.months++;
  if (stats) {
    profile.minutes += stats[0];
    profile.games += stats[1];
    profile.ratingTotal += stats[2];
  }
  if (profile.months < 6) return p;

  const avgRating = profile.ratingTotal / Math.max(1, profile.games);
  const age = p.age ?? 26;
  const estimate = Math.max(p.potential ?? overall(p), overall(p));
  const eligible = age <= 25 && profile.minutes >= 540 && profile.games >= 6 && avgRating >= 6.9 && estimate < profile.ceiling;
  const chance = age <= 20 ? 0.65 : age <= 23 ? 0.42 : 0.2;
  const next = eligible && rnd() < chance ? { ...p, potential: estimate + 1 } : p;
  profile.months = 0;
  profile.minutes = 0;
  profile.games = 0;
  profile.ratingTotal = 0;
  return next;
}

/**
 * Passagem do tempo entre duas datas: aniversários (idade) e, a cada virada de mês, a evolução dos jogadores.
 * Retorna as mudanças de overall dos jogadores do usuário para virar notícia.
 */
export function passTime(c: WorldCareer, from: string, to: string, rnd: () => number, userClub: string) {
  if (to <= from) return { birthdays: [] as string[], changes: [] as { name: string; from: number; to: number }[], potentialChanges: [] as { name: string; from: number; to: number }[] };
  const monthsCrossed = (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + (Number(to.slice(5, 7)) - Number(from.slice(5, 7)));
  const birthdays: string[] = [];
  const changes: { name: string; from: number; to: number }[] = [];
  const potentialChanges: { name: string; from: number; to: number }[] = [];
  c.progress ??= {};

  for (const [clubId, team] of Object.entries(c.squads)) {
    let changed = false;
    const players = team.players.map((p0) => {
      let p = p0;
      if (p.birthDate) {
        const age = ageOn(p.birthDate, to);
        if (age !== p.age) {
          if (clubId === userClub && (p.age ?? 0) < age) birthdays.push(`🎂 ${p.name} completa ${age} anos`);
          p = { ...p, age };
          changed = true;
        }
      }
      for (let i = 0; i < Math.min(monthsCrossed, 12); i++) {
        const before = overall(p);
        const potentialBefore = p.potential ?? before;
        let prog = (c.progress![p.id] ?? 0) + monthlyDelta(c, p, rnd);
        while (prog >= 1 && overall(p) < 97) {
          p = shiftAttributes(p, 1);
          prog -= 1;
        }
        while (prog <= -1 && overall(p) > 40) {
          p = shiftAttributes(p, -1);
          prog += 1;
        }
        c.progress![p.id] = Math.round(prog * 100) / 100;
        p = reviewPotential(c, p, i === 0 ? c.month?.[p.id] : undefined, rnd);
        const after = overall(p);
        if (after !== before) {
          changed = true;
          if (clubId === userClub) changes.push({ name: p.name, from: before, to: after });
        }
        if (clubId === userClub && p.potential !== potentialBefore) potentialChanges.push({ name: p.name, from: potentialBefore, to: p.potential! });
        // o desempenho só conta para o primeiro mês que virou
        if (i === 0) delete c.month?.[p.id];
      }
      return p;
    });
    if (changed) c.squads[clubId] = { ...team, players };
  }
  if (monthsCrossed > 0) c.month = {};
  return { birthdays, changes, potentialChanges };
}

/** Aplica a forma recente nos atributos para a partida (±2,4% no máximo). */
export function withForm(c: WorldCareer, setup: MatchSetup): MatchSetup {
  const form = c.form;
  if (!form) return setup;
  const team: TeamData = {
    ...setup.team,
    players: setup.team.players.map((p) => {
      const f = form[p.id];
      if (!f) return p;
      const k = 1 + f * 0.012;
      const a = { ...p.attributes };
      for (const key of ["pace", "shooting", "passing", "dribbling", "defending", "physical", "goalkeeping"] as const) a[key] = Math.round(a[key] * k);
      return { ...p, attributes: a };
    }),
  };
  return { ...setup, team };
}

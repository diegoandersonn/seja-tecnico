import { simulateMatch } from "../index";
import { autoLineup, isValidLineup, overall, POSITION_LABEL } from "../ratings";
import { emptyStatus, matchOptionsFor, rotatedSetup, seasonRng, serveAndApply, stripPlays } from "../season";
import { playerValue, youthPlayer } from "../career";
import type { MatchOptions, MatchResult, MatchSetup, Player, Position, TeamData } from "../types";
import { applyFixture, knockoutContext, newCompState, rescheduleAll, sortRows, startPhase } from "./competition";
import { addDays, shiftYear } from "./dates";
import { squadOf, type WorldData } from "./clubs";
import { ageOn, initializePotentialProfiles, passTime, trackPerformance, withForm } from "./development";
import type { ClubManagerState, CompDef, CompState, EntrantRef, Fixture, SeasonDef, WorldCareer } from "./types";

export const START_TODAY = "2026-12-21";

export const STYLE_NAME: Record<string, string> = {
  balanced: "Equilibrado",
  "tiki-taka": "Tiki-taka",
  counter: "Contra-ataque",
  "long-ball": "Bola longa",
  gegenpress: "Gegenpress",
};

export function seasonStartDate(year: number, startYear: number) {
  return year === 2027 && startYear === 2027 ? START_TODAY : `${year}-01-05`;
}

export function avgStrength(t: TeamData) {
  const top = t.players.map(overall).sort((a, b) => b - a).slice(0, 14);
  return top.reduce((a, b) => a + b, 0) / (top.length || 1);
}

export function createWorldCareer(world: WorldData, startYear: number, userClubId: string, seed: number): WorldCareer {
  const def = world.seasons[startYear];
  const user = squadOf(world, null, userClubId);
  const c: WorldCareer = {
    version: 3,
    startYear,
    year: startYear,
    date: seasonStartDate(startYear, startYear),
    userClubId,
    budget: Math.round(Math.max(5, (avgStrength(user) - 62) * 4) * 10) / 10,
    seed,
    rngCalls: 0,
    comps: def.competitions.map((d) => newCompState(d, startYear)),
    fixtures: [],
    status: {},
    squads: {},
    history: [],
    trophies: [],
    news: [],
    aiMode: "statistical",
    scheduleVersion: 2,
    humanClubIds: [userClubId],
    managers: {},
  };
  // elencos reais copiados para a carreira, com a idade de cada jogador na data de início
  for (const [id, t] of Object.entries(world.squads)) {
    c.squads[id] = { ...t, players: t.players.map((p) => (p.birthDate ? { ...p, age: ageOn(p.birthDate, c.date) } : p)) };
  }
  if (!c.squads[userClubId]) c.squads[userClubId] = structuredClone(user);
  initializePotentialProfiles(c);
  c.managers![userClubId] = { clubId: userClubId, budget: c.budget };
  c.ovrBase = Object.fromEntries(c.squads[userClubId].players.map((p) => [p.id, overall(p)]));
  news(c, `Você assumiu o comando do ${world.clubs[userClubId]?.name ?? userClubId} para a temporada ${startYear}.`);
  startReadyPhases(world, c);
  return c;
}

/** Orçamento inicial de um técnico novo: mesma fórmula da criação de carreira. */
export function startingBudget(c: WorldCareer, clubId: string): number {
  if (clubId === c.userClubId) return c.budget;
  const squad = c.squads[clubId];
  return squad ? Math.round(Math.max(5, (avgStrength(squad) - 62) * 4) * 10) / 10 : 0;
}

/** Obtém (e migra sob demanda) os dados privados de um técnico. */
export function managerState(c: WorldCareer, clubId: string): ClubManagerState {
  c.managers ??= {};
  return (c.managers[clubId] ??= {
    clubId,
    budget: startingBudget(c, clubId),
    tacticSets: clubId === c.userClubId ? c.tacticSets : undefined,
    activeSet: clubId === c.userClubId ? c.activeSet : undefined,
    matchPlan: clubId === c.userClubId ? c.matchPlan : undefined,
  });
}

/**
 * Compatibilidade para o motor legado, que ainda usa os campos do técnico
 * ativo. Copia somente o bloco do membro para a operação e o devolve ao final.
 */
export function withManager<T>(c: WorldCareer, clubId: string, fn: () => T): T {
  const manager = managerState(c, clubId);
  const legacy = { userClubId: c.userClubId, budget: c.budget, tacticSets: c.tacticSets, activeSet: c.activeSet, matchPlan: c.matchPlan };
  c.userClubId = clubId;
  c.budget = manager.budget;
  c.tacticSets = manager.tacticSets;
  c.activeSet = manager.activeSet;
  c.matchPlan = manager.matchPlan;
  try {
    return fn();
  } finally {
    manager.budget = c.budget;
    manager.tacticSets = c.tacticSets;
    manager.activeSet = c.activeSet;
    manager.matchPlan = c.matchPlan;
    c.userClubId = legacy.userClubId;
    c.budget = legacy.budget;
    c.tacticSets = legacy.tacticSets;
    c.activeSet = legacy.activeSet;
    c.matchPlan = legacy.matchPlan;
  }
}

/** Avança a data aplicando aniversários, a evolução mensal dos jogadores e o mercado dos times só de IA. */
function moveDate(world: WorldData, c: WorldCareer, to: string) {
  const from = c.date;
  c.date = to;
  const { birthdays, changes, potentialChanges } = passTime(c, from, to, seasonRng(c), c.userClubId);
  for (const b of birthdays) news(c, b);
  for (const ch of changes) news(c, `${ch.to > ch.from ? "📈" : "📉"} ${ch.name}: overall ${ch.from} → ${ch.to}`);
  for (const ch of potentialChanges) news(c, `🌟 ${ch.name}: projeção de potencial ${ch.from} → ${ch.to}`);
  simulateAiMarket(world, c);
}

function news(c: WorldCareer, text: string) {
  c.news.unshift({ date: c.date, text });
  if (c.news.length > 200) c.news.length = 200;
}

function recordTransfer(c: WorldCareer, transfer: NonNullable<WorldCareer["transfers"]>[number]) {
  c.transfers ??= [];
  c.transfers.unshift(transfer);
  if (c.transfers.length > 100) c.transfers.length = 100;
}

function statusOf(world: WorldData, c: WorldCareer, id: string) {
  return (c.status[id] ??= emptyStatus(squadOf(world, c, id)));
}

function startReadyPhases(world: WorldData, c: WorldCareer) {
  const rng = seasonRng(c);
  const countryOf = (id: string) => world.clubs[id]?.country;
  let progress = true;
  while (progress) {
    progress = false;
    for (const comp of c.comps) {
      if (comp.done) continue;
      const ph = comp.phases[comp.phase];
      if (ph && !ph.started && startPhase(c, comp, comp.phase, rng, countryOf)) progress = true;
    }
  }
}

export const isUserFixture = (c: WorldCareer, f: Fixture) => {
  const humans = c.humanClubIds ?? [c.userClubId];
  return humans.includes(f.home) || humans.includes(f.away);
};

export function compName(c: WorldCareer, id: string) {
  return c.comps.find((x) => x.id === id)?.def.name ?? id;
}

/** Próximo jogo do usuário ainda não disputado. */
export function nextUserFixture(c: WorldCareer, clubId = c.userClubId): Fixture | undefined {
  return c.fixtures.filter((f) => !f.s && (f.home === clubId || f.away === clubId)).sort((a, b) => a.date.localeCompare(b.date))[0];
}

/** Prepara escalações (com rodízio e desfalques), clima, árbitro e regras de mata-mata. */
export function prepareMatch(world: WorldData, c: WorldCareer, f: Fixture, extra: MatchOptions = {}) {
  const rng = seasonRng(c);
  const setupOf = (id: string): MatchSetup => {
    const t = squadOf(world, c, id);
    const manager = c.managers?.[id];
    const plan = manager?.matchPlan?.fixtureId === f.id ? manager.matchPlan : id === c.userClubId && c.matchPlan?.fixtureId === f.id ? c.matchPlan : undefined;
    return plan ? { team: { ...t, tactics: plan.tactics, lineup: plan.lineup }, tactics: plan.tactics, lineup: plan.lineup } : { team: t, tactics: t.tactics, lineup: t.lineup };
  };
  const sh = statusOf(world, c, f.home);
  const sa = statusOf(world, c, f.away);
  // o usuário escala quem quiser: só os desfalques são trocados automaticamente
  const withChem = (s: MatchSetup, id: string): MatchSetup => ({ ...s, team: { ...s.team, chemistry: c.chem?.[id] ?? 72 } });
  const home = withChem(withForm(c, rotatedSetup(setupOf(f.home), sh, f.comp)), f.home);
  const away = withChem(withForm(c, rotatedSetup(setupOf(f.away), sa, f.comp)), f.away);
  const options: MatchOptions = { ...matchOptionsFor(sh, sa, rng), ...knockoutContext(c, f), ...extra };
  const comp = c.comps.find((x) => x.id === f.comp);
  const ph = comp?.def.phases[f.phase];
  const neutralFinal = ph?.type === "knockout" && ph.legs === 1 && f.phase === comp!.def.phases.length - 1 && comp!.def.kind !== "state";
  if (comp?.def.kind === "super" || comp?.def.kind === "world" || neutralFinal)
    options.homeAdvantage = false;
  return { home, away, options, seed: Math.floor(rng() * 2 ** 31) };
}

/** Registra um resultado (de qualquer jogo) na carreira. */
export function recordResult(world: WorldData, c: WorldCareer, f: Fixture, r: MatchResult) {
  const rng = seasonRng(c);
  f.s = { h: r.home.stats.goals, a: r.away.stats.goals, et: r.extraTime || undefined };
  if (r.penalties) {
    f.s.ph = r.penalties[0];
    f.s.pa = r.penalties[1];
  }
  const comp = c.comps.find((x) => x.id === f.comp)!;
  for (const rep of [r.home, r.away]) {
    for (const p of rep.players) {
      const st = (comp.stats[p.id] ??= [0, 0, 0, 0]);
      st[0] += p.goals;
      st[1] += p.assists;
      st[2]++;
      st[3] += p.rating;
    }
    serveAndApply(statusOf(world, c, rep.teamId), squadOf(world, c, rep.teamId), rep, rng, f.comp);
  }
  trackPerformance(c, r);
  // entrosamento: cresce quando a base titular se repete e cai com muitas mudanças
  c.chem ??= {};
  c.lastXI ??= {};
  for (const rep of [r.home, r.away]) {
    const xi = rep.players.filter((p) => p.started).map((p) => p.id);
    const prev = c.lastXI[rep.teamId];
    const overlap = prev ? xi.filter((id) => prev.includes(id)).length : 9;
    const cur = c.chem[rep.teamId] ?? 72;
    const delta = overlap >= 10 ? 1.2 : overlap >= 8 ? 0.6 : overlap >= 6 ? -0.5 : -2;
    c.chem[rep.teamId] = Math.round(Math.max(50, Math.min(95, cur + delta)) * 10) / 10;
    c.lastXI[rep.teamId] = xi;
  }
  if (isUserFixture(c, f)) {
    if (c.matchPlan?.fixtureId === f.id) delete c.matchPlan;
    f.r = stripPlays(r);
    const mineRep = f.home === c.userClubId ? r.home : r.away;
    f.tac = `${mineRep.tactics.formation} · ${STYLE_NAME[mineRep.tactics.style ?? "balanced"] ?? "Equilibrado"}`;
    const mine = f.home === c.userClubId ? r.home : r.away;
    const other = f.home === c.userClubId ? r.away : r.home;
    const won = r.winner ? (r.winner === "home") === (f.home === c.userClubId) : null;
    if (comp.def.prize && won) c.budget = Math.round((c.budget + comp.def.prize.perWin) * 10) / 10;
    news(c, `${comp.def.short}: ${mine.name} ${mine.stats.goals} x ${other.stats.goals} ${other.name}${r.penalties ? ` (pên. ${f.home === c.userClubId ? r.penalties[0] : r.penalties[1]}-${f.home === c.userClubId ? r.penalties[1] : r.penalties[0]})` : ""}`);
  }
  const wasDone = comp.done;
  applyFixture(c, f, r.winner ?? null);
  if (!wasDone && comp.done) onCompDone(world, c, comp);
  startReadyPhases(world, c);
}

function onCompDone(world: WorldData, c: WorldCareer, comp: CompState) {
  const champ = world.clubs[comp.champion ?? ""]?.name ?? comp.champion;
  news(c, `🏆 ${comp.def.name} ${comp.year}: campeão ${champ}.`);
  if (comp.champion === c.userClubId) {
    c.trophies.push({ year: comp.year, comp: comp.def.name });
    if (comp.def.prize) c.budget = Math.round((c.budget + comp.def.prize.champion) * 10) / 10;
  }
}

/** Joga automaticamente um jogo que não é do usuário. */
function autoPlay(world: WorldData, c: WorldCareer, f: Fixture) {
  const p = prepareMatch(world, c, f);
  const r = simulateMatch(p.home, p.away, c.aiMode, p.seed, p.options);
  recordResult(world, c, f, r);
}

/**
 * Avança o calendário jogando as partidas dos outros clubes, até o próximo jogo do usuário
 * (que fica pendente para ele assistir ou simular) ou o fim da temporada.
 */
export function advance(world: WorldData, c: WorldCareer, opts: { untilDate?: string } = {}): { userFixture?: Fixture; seasonOver?: boolean } {
  if ((c.scheduleVersion ?? 0) < 2) {
    rescheduleAll(c);
    c.scheduleVersion = 2;
  }
  let guard = 0;
  while (guard++ < 5000) {
    startReadyPhases(world, c);
    const pending = c.fixtures.filter((f) => !f.s).sort((a, b) => a.date.localeCompare(b.date));
    if (!pending.length) {
      if (c.comps.every((x) => x.done)) return { seasonOver: true };
      // fase aguardando outra competição: avança um dia
      c.date = addDays(c.date, 1);
      continue;
    }
    const day = pending[0].date;
    if (opts.untilDate && day > opts.untilDate) {
      c.date = opts.untilDate;
      return {};
    }
    if (day > c.date) moveDate(world, c, day);
    const today = pending.filter((f) => f.date === day);
    const user = today.find((f) => isUserFixture(c, f));
    for (const f of today) if (!isUserFixture(c, f)) autoPlay(world, c, f);
    if (user) return { userFixture: user };
  }
  return {};
}

/** Simula o jogo pendente do usuário (sem assistir). */
export function simulateUserFixture(world: WorldData, c: WorldCareer, f: Fixture, mode: "statistical" | "detailed") {
  const p = prepareMatch(world, c, f);
  const r = simulateMatch(p.home, p.away, mode, p.seed, p.options);
  recordResult(world, c, f, r);
  return r;
}

// ---------- virada de temporada ----------

const CONMEBOL = new Set(["ARG", "BOL", "BRA", "CHI", "COL", "ECU", "PAR", "PER", "URU", "VEN"]);

function champion(c: WorldCareer, id: string) {
  return c.comps.find((x) => x.id === id)?.champion;
}

/** Cria a próxima temporada a partir dos resultados simulados, usando a anterior como modelo. */
export function deriveSeason(world: WorldData, c: WorldCareer, template: SeasonDef, year: number): SeasonDef {
  const shift = year - template.year;
  const league = c.comps.find((x) => x.def.kind === "national-league");
  const table = league ? sortRows(league.phases[league.phases.length - 1].table ?? []).map((r) => r.id) : [];
  const liberta = champion(c, "libertadores");
  const sula = champion(c, "sul-americana");
  const cdb = champion(c, "copa-do-brasil");
  const isBra = (id: string) => world.clubs[id]?.country === "BRA";

  const libertaOrder = [...new Set([liberta && isBra(liberta) ? liberta : "", cdb ?? "", ...table].filter(Boolean))];
  const libertaSet = new Set<string>();

  const replaceBra = (comp: CompDef, order: string[], taken: Set<string>): CompDef => {
    const queue = order.filter((id) => !taken.has(id));
    const next = () => {
      const id = queue.shift();
      if (id) taken.add(id);
      return id;
    };
    const mapRef = (r: EntrantRef): EntrantRef => (typeof r === "string" && isBra(r) ? next() ?? r : r);
    // fases mais avançadas recebem os melhores classificados
    const phases = comp.phases.map((p) => structuredClone(p));
    for (let i = phases.length - 1; i >= 0; i--) {
      const p = phases[i];
      if (p.type === "league") p.clubs = p.clubs.map(mapRef);
      else if (p.type === "groups") p.groups = p.groups.map((g) => ({ ...g, clubs: g.clubs.map(mapRef) }));
      else if (p.type === "knockout") p.entrants = p.entrants?.map(mapRef);
    }
    return { ...comp, phases };
  };

  const competitions = template.competitions.map((tpl) => {
    let d: CompDef = structuredClone(tpl);
    if (d.id === "libertadores") d = replaceBra(d, libertaOrder, libertaSet);
    else if (d.id === "sul-americana") d = replaceBra(d, [sula && isBra(sula) ? sula : "", ...table].filter(Boolean), new Set(libertaSet));
    else if (d.id === "supercopa") {
      const a = table[0];
      const b = cdb && cdb !== a ? cdb : table[1];
      d.phases = d.phases.map((p) => (p.type === "knockout" ? { ...p, fixedTies: [[a, b]] } : p));
    } else if (d.id === "recopa" && liberta && sula) {
      d.phases = d.phases.map((p) => (p.type === "knockout" ? { ...p, fixedTies: [[liberta, sula]] } : p));
    } else if (d.id === "intercontinental" && liberta) {
      const swap = (r: EntrantRef): EntrantRef => (typeof r === "string" && CONMEBOL.has(world.clubs[r]?.country ?? "") ? liberta : r);
      d.phases = d.phases.map((p) =>
        p.type === "knockout"
          ? { ...p, entrants: p.entrants?.map(swap), fixedTies: p.fixedTies?.map(([x, y]) => [swap(x), swap(y)] as [EntrantRef, EntrantRef]) }
          : p,
      );
    }
    d.phases = d.phases.map((p) => ({ ...p, window: [shiftYear(p.window[0], shift), shiftYear(p.window[1], shift)] as [string, string] }));
    return d;
  });
  // Sobe/queda entre Série A, B e C pela tabela da temporada encerrada.
  // A Série C ainda não tem rebaixamento (Série D não existe): os últimos ficam.
  const tableOrder = (compId: string): string[] => {
    const comp = c.comps.find((x) => x.id === compId);
    const table = comp?.phases.map((p) => p.table).find((t) => t?.length);
    return table ? sortRows(table).map((r) => r.id) : [];
  };
  const [orderA, orderB, orderC] = [tableOrder("brasileirao-a"), tableOrder("brasileirao-b"), tableOrder("brasileirao-c")];
  if (orderA.length >= 8 && orderB.length >= 8 && orderC.length >= 8) {
    const swapDivision = (compId: string, clubs: string[]) => {
      const d = competitions.find((x) => x.id === compId);
      if (!d) return;
      d.phases = d.phases.map((p) => (p.type === "league" ? { ...p, clubs } : p));
    };
    swapDivision("brasileirao-a", [...orderA.slice(0, -4), ...orderB.slice(0, 4)]);
    swapDivision("brasileirao-b", [...orderA.slice(-4), ...orderB.slice(4, -4), ...orderC.slice(0, 4)]);
    swapDivision("brasileirao-c", [...orderB.slice(-4), ...orderC.slice(4)]);
  }
  return { year, competitions };
}

export function endSeason(world: WorldData, c: WorldCareer, templateSeason: SeasonDef) {
  const rng = seasonRng(c);
  const league = c.comps
    .filter((x) => x.def.kind === "national-league")
    .find((x) => x.phases.some((p) => p.table?.some((r) => r.id === c.userClubId)));
  const table = league?.phases.map((p) => p.table).find((t) => t?.some((r) => r.id === c.userClubId));
  const pos = table ? sortRows(table).findIndex((r) => r.id === c.userClubId) + 1 : 0;
  const titles = c.comps.filter((x) => x.champion === c.userClubId).map((x) => x.def.name);
  const userSquad = squadOf(world, c, c.userClubId);
  const competitions = c.comps
    .filter((comp) => comp.phases.some((phase) => phase.clubs.includes(c.userClubId)))
    .map((comp) => {
      const tablePhase = comp.phases.find((phase) => phase.table?.some((row) => row.id === c.userClubId));
      const group = comp.phases.flatMap((phase) => phase.groups ?? []).find((entry) => entry.clubs.includes(c.userClubId));
      const lastPhase = [...comp.phases.keys()].reverse().find((index) => comp.phases[index].clubs.includes(c.userClubId));
      const campaign = comp.champion === c.userClubId
        ? "Campeão"
        : tablePhase?.table
          ? `${sortRows(tablePhase.table).findIndex((row) => row.id === c.userClubId) + 1}º lugar`
          : group
            ? `Grupo ${group.name}: ${sortRows(group.table).findIndex((row) => row.id === c.userClubId) + 1}º lugar`
            : lastPhase === undefined ? "—" : comp.def.phases[lastPhase].name;
      return { id: comp.id, name: comp.def.short, campaign };
    });
  const squad = userSquad.players.map((player) => {
    const stats = c.comps.reduce(
      (total, comp) => {
        const current = comp.stats[player.id] ?? [0, 0, 0, 0];
        return [total[0] + current[0], total[1] + current[1], total[2] + current[2], total[3] + current[3]] as [number, number, number, number];
      },
      [0, 0, 0, 0] as [number, number, number, number],
    );
    return {
      id: player.id,
      name: player.name,
      number: player.number,
      position: player.position,
      overall: overall(player),
      age: player.age,
      goals: stats[0],
      assists: stats[1],
      appearances: stats[2],
      rating: stats[2] ? stats[3] / stats[2] : 0,
    };
  });
  c.history.unshift({ year: c.year, titles, leaguePos: pos, competitions, squad });
  const prizeFactor = league?.def.id === "brasileirao-b" ? 0.4 : league?.def.id === "brasileirao-c" ? 0.2 : 1;
  const prize = pos ? Math.max(1, (40 - pos * 1.8) * prizeFactor) : 5 * prizeFactor;
  c.budget = Math.round((c.budget + prize) * 10) / 10;
  news(c, `Temporada ${c.year} encerrada${pos ? `: ${pos}º no ${league?.def.short ?? "Brasileirão"}` : ""}. Premiação de ${prize.toFixed(1)} mi.`);

  // a evolução acontece mês a mês (development.ts); aqui só as aposentadorias
  const ids = new Set([...Object.keys(world.squads), ...Object.keys(c.squads)]);
  for (const id of ids) {
    const t = squadOf(world, c, id);
    const players: Player[] = t.players.map((p) => {
      const e = p;
      if ((e.age ?? 0) >= 36 && overall(e) < 74 && rng() < 0.5) {
        if (id === c.userClubId) news(c, `${p.name} se aposentou.`);
        return youthPlayer(id, p.position, rng, 4);
      }
      return e;
    });
    const team = { ...t, players };
    // reescala automaticamente se algum titular se aposentou
    c.squads[id] = isValidLineup(team, t.tactics, t.lineup) ? team : { ...team, lineup: autoLineup(team, t.tactics.formation) };
  }

  // guarda os jogos do usuário desta temporada no histórico
  const archived = c.fixtures
    .filter((f) => isUserFixture(c, f) && f.s)
    .map((f) => {
      const comp = c.comps.find((x) => x.id === f.comp);
      return { ...f, r: undefined, year: c.year, compName: comp?.def.short ?? f.comp, phaseName: comp?.def.phases[f.phase]?.name ?? "" };
    });
  c.archive = [...(c.archive ?? []), ...archived];

  const nextYear = c.year + 1;
  const def = deriveSeason(world, c, templateSeason, nextYear);
  c.year = nextYear;
  moveDate(world, c, `${nextYear}-01-05`);
  c.ovrBase = Object.fromEntries(squadOf(world, c, c.userClubId).players.map((p) => [p.id, overall(p)]));
  c.comps = def.competitions.map((d) => newCompState(d, nextYear));
  c.fixtures = [];
  c.status = {};
  startReadyPhases(world, c);
}

// ---------- mercado ----------

export interface Offer {
  player: Player;
  clubId: string;
  price: number;
}

/**
 * Times só de IA também mexem no elenco durante a janela: um clube com pouca gente numa posição
 * "compra" de outro clube com sobra ali. Sem orçamento controlado (como na venda aleatória do
 * usuário) — só move o jogador e registra o negócio, pro preço aparecer no feed de transferências.
 */
function simulateAiMarket(world: WorldData, c: WorldCareer) {
  if (!isTransferWindowOpen(c.date)) return;
  const humans = new Set(c.humanClubIds ?? [c.userClubId]);
  const ids = [...new Set([...Object.keys(world.squads), ...Object.keys(c.squads)])].filter(
    (id) => !humans.has(id) && world.clubs[id]?.country === "BRA",
  );
  if (ids.length < 2) return;
  const rng = seasonRng(c);
  const positions = Object.keys(POSITION_LABEL) as Position[];
  // Avanços de calendário pulam vários dias de uma vez; duas tentativas por avanço
  // mantêm o mercado vivo sem lotar o feed.
  const attempts = Math.max(2, Math.round(ids.length * 0.04));
  for (let i = 0; i < attempts; i++) {
    if (rng() > 0.55) continue; // nem todo dia tem negócio
    const buyerId = ids[Math.floor(rng() * ids.length)];
    const sellerId = ids[Math.floor(rng() * ids.length)];
    if (sellerId === buyerId) continue;
    const buyer = squadOf(world, c, buyerId);
    if (buyer.players.length >= 30) continue;
    const counts = new Map<Position, number>();
    for (const p of buyer.players) counts.set(p.position, (counts.get(p.position) ?? 0) + 1);
    const need = positions.map((pos) => ({ pos, n: counts.get(pos) ?? 0 })).sort((a, b) => a.n - b.n)[0].pos;
    const seller = squadOf(world, c, sellerId);
    const surplus = seller.players.filter((p) => p.position === need);
    if (surplus.length <= 2 || seller.players.length <= 20) continue; // não desfalca quem vende
    const player = surplus[Math.floor(rng() * surplus.length)];
    const price = Math.round(playerValue(player) * (0.8 + rng() * 0.3) * 10) / 10;

    const remaining = seller.players.filter((p) => p.id !== player.id);
    const lineup = seller.lineup.includes(player.id)
      ? rotatedSetup(
          { team: { ...seller, players: remaining }, tactics: seller.tactics, lineup: seller.lineup.map((x) => (x === player.id ? "" : x)) },
          emptyStatus(seller),
        ).lineup
      : seller.lineup;
    c.squads[sellerId] = { ...seller, players: remaining, lineup };
    const used = new Set(buyer.players.map((p) => p.number));
    let number = player.number;
    while (used.has(number)) number++;
    c.squads[buyerId] = { ...buyer, players: [...buyer.players, { ...player, number }] };

    recordTransfer(c, { date: c.date, playerId: player.id, playerName: player.name, position: player.position, from: sellerId, to: buyerId, price });
    news(c, `${player.name} (${POSITION_LABEL[player.position]}) vai do ${world.clubs[sellerId]?.shortName} para o ${world.clubs[buyerId]?.shortName} por ${price} mi.`);
  }
}

/** Janelas de transferência (simplificado, estilo Brasil): 1º jan–31 mar e 1º jul–31 ago. */
export function isTransferWindowOpen(date: string): boolean {
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  const between = (m1: number, d1: number, m2: number, d2: number) => (m > m1 || (m === m1 && d >= d1)) && (m < m2 || (m === m2 && d <= d2));
  return between(1, 1, 3, 31) || between(7, 1, 8, 31);
}

export function marketList(world: WorldData, c: WorldCareer, filter: { maxPrice?: number; position?: string; search?: string } = {}): Offer[] {
  const out: Offer[] = [];
  // Clubes de técnicos humanos não entram no mercado: negociação entre humanos
  // exige proposta/aceite (ainda não implementado) — sem compra unilateral.
  const humans = new Set(c.humanClubIds ?? [c.userClubId]);
  const ids = new Set([...Object.keys(world.squads), ...Object.keys(c.squads)]);
  for (const id of ids) {
    if (humans.has(id)) continue;
    for (const p of squadOf(world, c, id).players) {
      const price = Math.round(playerValue(p) * 1.3 * 10) / 10;
      if (filter.maxPrice !== undefined && price > filter.maxPrice) continue;
      if (filter.position && p.position !== filter.position) continue;
      if (filter.search && !p.name.toLowerCase().includes(filter.search.toLowerCase())) continue;
      out.push({ player: p, clubId: id, price });
    }
  }
  return out.sort((a, b) => overall(b.player) - overall(a.player));
}

export function buy(world: WorldData, c: WorldCareer, offer: Offer): string | null {
  if ((c.humanClubIds ?? []).includes(offer.clubId)) return "Clube de outro técnico não negocia jogadores";
  if (!isTransferWindowOpen(c.date)) return "A janela de transferências está fechada";
  const mine = squadOf(world, c, c.userClubId);
  if (offer.price > c.budget) return "Orçamento insuficiente";
  if (mine.players.length >= 32) return "Elenco cheio (máximo 32)";
  const seller = squadOf(world, c, offer.clubId);
  if (seller.players.length <= 18) return "O clube vendedor não negocia: elenco curto";
  c.budget = Math.round((c.budget - offer.price) * 10) / 10;
  c.squads[offer.clubId] = {
    ...seller,
    players: seller.players.filter((p) => p.id !== offer.player.id),
    lineup: seller.lineup.includes(offer.player.id) ? rotatedSetup({ team: { ...seller, players: seller.players.filter((p) => p.id !== offer.player.id) }, tactics: seller.tactics, lineup: seller.lineup.filter((x) => x !== offer.player.id).concat([""]) }, emptyStatus(seller)).lineup : seller.lineup,
  };
  const used = new Set(mine.players.map((p) => p.number));
  let number = offer.player.number;
  while (used.has(number)) number++;
  c.squads[c.userClubId] = { ...mine, players: [...mine.players, { ...offer.player, number }] };
  recordTransfer(c, { date: c.date, playerId: offer.player.id, playerName: offer.player.name, position: offer.player.position, from: offer.clubId, to: c.userClubId, price: offer.price });
  news(c, `Contratado: ${offer.player.name} (${world.clubs[offer.clubId]?.name}) por ${offer.price} mi.`);
  return null;
}

export function sell(world: WorldData, c: WorldCareer, playerId: string): string | null {
  if (!isTransferWindowOpen(c.date)) return "A janela de transferências está fechada";
  const mine = squadOf(world, c, c.userClubId);
  const p = mine.players.find((x) => x.id === playerId);
  if (!p) return "Jogador não encontrado";
  if (mine.players.length <= 18) return "Elenco mínimo de 18 jogadores";
  if (p.position === "GK" && mine.players.filter((x) => x.position === "GK").length <= 2) return "Você precisa de pelo menos 2 goleiros";
  const rng = seasonRng(c);
  const humans = new Set(c.humanClubIds ?? [c.userClubId]);
  const buyers = Object.keys(world.squads).filter((id) => !humans.has(id) && world.clubs[id]?.country === "BRA");
  const buyer = buyers[Math.floor(rng() * buyers.length)];
  const price = Math.round(playerValue(p) * 0.9 * 10) / 10;
  c.budget = Math.round((c.budget + price) * 10) / 10;
  const remaining = mine.players.filter((x) => x.id !== playerId);
  const lineup = mine.lineup.includes(playerId)
    ? rotatedSetup({ team: { ...mine, players: remaining }, tactics: mine.tactics, lineup: mine.lineup.map((x) => (x === playerId ? "" : x)) }, emptyStatus(mine)).lineup
    : mine.lineup;
  c.squads[c.userClubId] = { ...mine, players: remaining, lineup };
  if (buyer) {
    const b = squadOf(world, c, buyer);
    c.squads[buyer] = { ...b, players: [...b.players, p] };
    recordTransfer(c, { date: c.date, playerId: p.id, playerName: p.name, position: p.position, from: c.userClubId, to: buyer, price });
  }
  news(c, `${p.name} vendido ao ${world.clubs[buyer]?.name ?? "exterior"} por ${price} mi.`);
  return null;
}

import { eq, inArray, sql } from "drizzle-orm";
import { sortRows } from "@seja/engine/world/competition";
import type { WorldCareer } from "@seja/engine/world/types";
import { db } from "../db";
import { career, careerMember, user } from "../db/schema";

type Parts = Pick<WorldCareer, "multiplayer" | "comps" | "fixtures" | "trophies" | "managers" | "userClubId" | "budget">;

function summarize(state: Parts, clubId: string, today: string) {
  const compName = (id: string) => state.comps.find((c) => c.id === id)?.def.short ?? id;
  const mine = state.fixtures.filter((f) => f.home === clubId || f.away === clubId).sort((a, b) => a.date.localeCompare(b.date));
  const match = (f: (typeof mine)[number]) => ({ date: f.date, comp: compName(f.comp), opponent: f.home === clubId ? f.away : f.home, home: f.home === clubId });

  let league: { name: string; position: number; points: number; played: number } | null = null;
  for (const comp of state.comps.filter((c) => c.def.kind === "national-league")) {
    const table = comp.phases.map((p) => p.table).find((t) => t?.some((r) => r.id === clubId));
    if (!table) continue;
    const position = sortRows(table).findIndex((r) => r.id === clubId) + 1;
    const row = table.find((r) => r.id === clubId)!;
    league = { name: comp.def.short, position, points: row.pts, played: row.p };
  }

  const upcoming = mine.filter((f) => !f.s && f.date >= today).slice(0, 3);
  const last = [...mine].reverse().find((f) => f.s);
  let lastResult = null;
  if (last?.s) {
    const home = last.home === clubId;
    const [goals, against] = home ? [last.s.h, last.s.a] : [last.s.a, last.s.h];
    const pens = last.s.ph === undefined ? 0 : (home ? last.s.ph - last.s.pa! : last.s.pa! - last.s.ph);
    const diff = goals - against || pens;
    lastResult = { ...match(last), goals, against, outcome: (diff > 0 ? "V" : diff < 0 ? "D" : "E") as "V" | "E" | "D" };
  }

  return {
    multiplayer: !!state.multiplayer,
    budget: state.managers?.[clubId]?.budget ?? (state.userClubId === clubId ? state.budget : 0),
    titles: state.trophies.length,
    played: mine.filter((f) => f.s).length,
    league,
    upcoming: upcoming.map(match),
    last: lastResult,
  };
}

/** Resumo de cada carreira para a tela inicial. Lê só os campos usados: os elencos são a maior parte do estado. */
export async function listCareers(userId: string) {
  const field = <T>(name: keyof WorldCareer) => sql<T>`${career.state} -> ${sql.raw(`'${name}'`)}`;
  const rows = await db
    .select({
      id: career.id,
      clubId: careerMember.clubId,
      year: career.year,
      date: career.date,
      updatedAt: career.updatedAt,
      role: careerMember.role,
      multiplayer: field<Parts["multiplayer"] | null>("multiplayer"),
      comps: field<Parts["comps"]>("comps"),
      fixtures: field<Parts["fixtures"]>("fixtures"),
      trophies: field<Parts["trophies"]>("trophies"),
      managers: field<Parts["managers"] | null>("managers"),
      userClubId: field<string>("userClubId"),
      budget: field<number>("budget"),
    })
    .from(career)
    .innerJoin(careerMember, eq(careerMember.careerId, career.id))
    .where(eq(careerMember.userId, userId))
    .orderBy(sql`${career.updatedAt} desc`);

  const members = rows.length
    ? await db
        .select({ careerId: careerMember.careerId, userId: careerMember.userId, clubId: careerMember.clubId, name: user.name })
        .from(careerMember)
        .innerJoin(user, eq(user.id, careerMember.userId))
        .where(inArray(careerMember.careerId, rows.map((r) => r.id)))
    : [];

  return rows.map(({ multiplayer, comps, fixtures, trophies, managers, userClubId, budget, ...row }) => {
    const visible = !multiplayer || multiplayer.started;
    const state: Parts = { multiplayer: multiplayer ?? undefined, comps, fixtures, trophies, managers: managers ?? undefined, userClubId, budget };
    return {
      ...row,
      visible,
      summary: visible ? summarize(state, row.clubId, row.date) : undefined,
      others: members.filter((m) => m.careerId === row.id && m.userId !== userId).map((m) => ({ name: m.name, clubId: m.clubId })),
    };
  });
}

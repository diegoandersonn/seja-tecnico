import { and, desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { WorldCareer } from "@seja/engine/world/types";
import { createWorldCareer, managerState } from "@seja/engine/world/career";
import { WORLD, brazilianLeagueClubs, serieAClubs } from "@seja/data";
import { db } from "../db";
import { career, careerMember } from "../db/schema";
import { GameError } from "./validate";

export interface CareerRow {
  id: string;
  version: number;
  state: WorldCareer;
  ownerId: string;
  clubId: string;
  role: "owner" | "member";
}

/** Estado apresentado ao membro: nunca expõe o bloco de gerenciamento do dono. */
export function careerView(row: CareerRow): CareerRow {
  const state = structuredClone(row.state);
  const manager = managerState(state, row.clubId);
  state.userClubId = row.clubId;
  state.budget = manager.budget;
  state.tacticSets = manager.tacticSets;
  state.activeSet = manager.activeSet;
  state.matchPlan = manager.matchPlan;
  // a notícia de boas-vindas nasce com o clube provisório do lobby
  if (state.multiplayer) {
    const club = WORLD.clubs[row.clubId]?.name;
    state.news = state.news.flatMap((item) => {
      if (!item.text.startsWith("Você assumiu o comando do ")) return [item];
      return club ? [{ ...item, text: `Você assumiu o comando do ${club} para a temporada ${state.startYear}.` }] : [];
    });
  }
  return { ...row, state };
}

/** Fila por carreira: duas ações da mesma carreira nunca rodam ao mesmo tempo. */
const queues = new Map<string, Promise<unknown>>();
export function withCareerLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(id) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  queues.set(
    id,
    run.catch(() => undefined),
  );
  return run;
}

export async function listCareers(userId: string) {
  const rows = await db
    .select({ id: career.id, clubId: careerMember.clubId, year: career.year, date: career.date, updatedAt: career.updatedAt, role: careerMember.role, state: career.state })
    .from(career)
    .innerJoin(careerMember, eq(careerMember.careerId, career.id))
    .where(eq(careerMember.userId, userId))
    .orderBy(desc(career.updatedAt));
  return rows.map(({ state, ...row }) => ({ ...row, visible: !(state as WorldCareer).multiplayer || !!(state as WorldCareer).multiplayer?.started }));
}

export async function createCareer(userId: string, startYear: number, clubId: string | undefined, multiplayer = false): Promise<CareerRow> {
  if (startYear !== 2026 && startYear !== 2027) throw new GameError("Temporada inválida");
  if (!multiplayer && (!clubId || !brazilianLeagueClubs(startYear).includes(clubId))) throw new GameError("Clube inválido para essa temporada");
  const initialClubId = clubId && brazilianLeagueClubs(startYear).includes(clubId) ? clubId : serieAClubs(startYear)[0]!;
  const seed = Math.floor(Math.random() * 2 ** 31);
  const state = createWorldCareer(WORLD, startYear, initialClubId, seed);
  if (multiplayer) {
    state.multiplayer = { inviteSent: false, started: false };
    state.humanClubIds = [];
    state.managers = {};
  } else managerState(state, initialClubId).userId = userId;
  const id = randomUUID();
  const memberClubId = multiplayer ? `__pending__${userId}` : initialClubId;
  await db.insert(career).values({ id, userId, clubId: initialClubId, year: state.year, date: state.date, state });
  await db.insert(careerMember).values({ careerId: id, userId, clubId: memberClubId, role: "owner" });
  return { id, version: 1, state, ownerId: userId, clubId: memberClubId, role: "owner" };
}

export async function loadCareer(userId: string, id: string): Promise<CareerRow> {
  const [row] = await db
    .select({ id: career.id, version: career.version, state: career.state, ownerId: career.userId, clubId: careerMember.clubId, role: careerMember.role })
    .from(career)
    .innerJoin(careerMember, eq(careerMember.careerId, career.id))
    .where(and(eq(career.id, id), eq(careerMember.userId, userId)));
  if (!row) throw new GameError("Carreira não encontrada");
  return { id: row.id, version: row.version, state: row.state as WorldCareer, ownerId: row.ownerId, clubId: row.clubId, role: row.role as "owner" | "member" };
}

export async function saveCareer(userId: string, row: CareerRow) {
  const version = row.version + 1;
  await db
    .update(career)
    .set({ state: row.state, version, year: row.state.year, date: row.state.date, clubId: row.state.userClubId })
    .where(eq(career.id, row.id));
  row.version = version;
}

export async function deleteCareer(userId: string, id: string) {
  await db.delete(career).where(and(eq(career.id, id), eq(career.userId, userId)));
}

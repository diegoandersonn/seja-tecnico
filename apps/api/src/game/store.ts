import { and, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { WorldCareer } from "@seja/engine/world/types";
import { createWorldCareer, managerState } from "@seja/engine/world/career";
import { WORLD, playableLeagueClubs, serieAClubs } from "@seja/data";
import { db } from "../db";
import { career, careerMember } from "../db/schema";
import { GameError } from "./validate";

export class CareerConflict extends Error {}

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
  state.managers = { [row.clubId]: manager };
  state.transferOffers = state.transferOffers?.filter((offer) => offer.sellerClubId === row.clubId || offer.buyerClubId === row.clubId);
  if (state.listings) state.listings = Object.fromEntries(Object.entries(state.listings).filter(([, listing]) => listing.clubId === row.clubId));
  if (state.listingNotices) state.listingNotices = { [row.clubId]: state.listingNotices[row.clubId] };
  delete state.transferOfferSequence;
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

export async function createCareer(userId: string, startYear: number, clubId: string | undefined, multiplayer = false): Promise<CareerRow> {
  if (startYear !== 2026 && startYear !== 2027) throw new GameError("Temporada inválida");
  if (!multiplayer && (!clubId || !playableLeagueClubs(startYear).includes(clubId))) throw new GameError("Clube inválido para essa temporada");
  const initialClubId = clubId && playableLeagueClubs(startYear).includes(clubId) ? clubId : serieAClubs(startYear)[0]!;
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

/**
 * O estado pesa centenas de KB e é a maior parte do tráfego do banco: fica em memória
 * e só é lido de novo quando a versão muda. Quem usa recebe sempre uma cópia.
 */
const stateCache = new Map<string, { version: number; state: WorldCareer }>();
function remember(id: string, version: number, state: WorldCareer) {
  stateCache.delete(id);
  stateCache.set(id, { version, state: structuredClone(state) });
  if (stateCache.size > 20) stateCache.delete(stateCache.keys().next().value!);
}

/** Versão atual e papel do membro, sem trazer o estado. */
export async function careerHead(userId: string, id: string) {
  const [row] = await db
    .select({ id: career.id, version: career.version, ownerId: career.userId, clubId: careerMember.clubId, role: careerMember.role })
    .from(career)
    .innerJoin(careerMember, eq(careerMember.careerId, career.id))
    .where(and(eq(career.id, id), eq(careerMember.userId, userId)));
  if (!row) throw new GameError("Carreira não encontrada");
  return { ...row, role: row.role as "owner" | "member" };
}

export async function loadCareer(userId: string, id: string): Promise<CareerRow> {
  const head = await careerHead(userId, id);
  const cached = stateCache.get(id);
  if (cached?.version === head.version) return { ...head, state: structuredClone(cached.state) };
  const [row] = await db.select({ version: career.version, state: career.state }).from(career).where(eq(career.id, id));
  if (!row) throw new GameError("Carreira não encontrada");
  const state = row.state as WorldCareer;
  remember(id, row.version, state);
  return { ...head, version: row.version, state };
}

export async function saveCareer(userId: string, row: CareerRow) {
  const [saved] = await db
    .update(career)
    .set({ state: row.state, version: sql`${career.version} + 1`, year: row.state.year, date: row.state.date, clubId: row.state.userClubId })
    .where(and(eq(career.id, row.id), eq(career.version, row.version)))
    .returning({ version: career.version });
  if (!saved) throw new CareerConflict("A carreira foi alterada. Atualize os dados para continuar.");
  row.version = saved.version;
  remember(row.id, row.version, row.state);
}

export async function deleteCareer(userId: string, id: string) {
  await db.delete(career).where(and(eq(career.id, id), eq(career.userId, userId)));
  stateCache.delete(id);
}

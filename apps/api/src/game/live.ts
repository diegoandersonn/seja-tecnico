import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { DetailedMatch, overall, type MatchOptions, type MatchResult, type MatchSetup, type Side, type Tactics } from "@seja/engine";
import { subOptions } from "@seja/engine/state";
import { prepareMatch, recordResult } from "@seja/engine/world/career";
import { WORLD } from "@seja/data";
import { db } from "../db";
import { careerMember, liveMatch } from "../db/schema";
import { pendingTodayFixture } from "./actions";
import { careerView, loadCareer, saveCareer, withCareerLock } from "./store";
import { GameError } from "./validate";

type LiveState = "lobby" | "live" | "paused" | "finished";
type LiveCommand = {
  step: number;
  userId: string;
  type: "tactics" | "substitute" | "pause" | "resume" | "ai";
  payload?: unknown;
  createdAt: string;
};
type Prepared = { home: MatchSetup; away: MatchSetup; options: MatchOptions; seed: number };
type Presence = Record<string, { connectedAt: string; lastSeenAt: string; disconnectedAt?: string }>;
type Stored = typeof liveMatch.$inferSelect;

const asPrepared = (value: unknown) => value as Prepared;
const asCommands = (value: unknown) => value as LiveCommand[];
const asPresence = (value: unknown) => value as Presence;

function sideFor(match: Stored, userId: string): Side | null {
  if (match.homeUserId === userId) return "home";
  if (match.awayUserId === userId) return "away";
  return null;
}

function managerView(engine: DetailedMatch, side: Side) {
  const team = engine.team(side);
  const bench = new Set(subOptions(team).map((player) => player.player.id));
  return {
    side,
    subsUsed: team.subsUsed,
    tactics: team.tactics,
    players: team.players.map((player) => ({
      id: player.player.id,
       name: player.player.name,
       position: player.player.position,
       slot: player.slot,
       slotIndex: player.slotIndex,
       onPitch: player.onPitch,
      available: bench.has(player.player.id),
      energy: Math.round(player.energy),
      ovr: overall(player.player),
      rating: Math.round(player.rating * 10) / 10,
    })),
  };
}

function sanitizeTactics(engine: DetailedMatch, side: Side, tactics: Tactics): Tactics {
  const current = engine.team(side).tactics;
  return {
    ...current,
    mentality: Math.max(-2, Math.min(2, Math.round(tactics.mentality ?? current.mentality))) as Tactics["mentality"],
    pressing: Math.max(1, Math.min(5, Math.round(tactics.pressing ?? current.pressing))),
    tempo: Math.max(1, Math.min(5, Math.round(tactics.tempo ?? current.tempo))),
    defensiveLine: (["low", "medium", "high"] as const).includes(tactics.defensiveLine) ? tactics.defensiveLine : current.defensiveLine,
    style: (["balanced", "tiki-taka", "counter", "long-ball", "gegenpress"] as const).includes(tactics.style as never) ? tactics.style : current.style,
  };
}

function applyCommand(engine: DetailedMatch, command: LiveCommand, match: Stored) {
  const side = sideFor(match, command.userId);
  if (command.type === "ai") {
    if (command.payload === "home" || command.payload === "away") engine.setManual(command.payload, false);
    return;
  }
  if (!side) return;
  if (command.type === "tactics") engine.userTactics(side, command.payload as Tactics);
  if (command.type === "substitute") {
    const payload = command.payload as { outId: string; inId: string };
    engine.userSubstitute(side, payload.outId, payload.inId);
  }
}

/** Reconstrói o motor exclusivamente a partir do setup, contador e log de comandos. */
function rebuild(match: Stored) {
  const prepared = asPrepared(match.prepared);
  const engine = new DetailedMatch(prepared.home, prepared.away, prepared.seed, prepared.options);
  const commands = asCommands(match.commands);
  for (let step = 0; step < match.step && !engine.isFinished; step++) {
    for (const command of commands) if (command.step === step) applyCommand(engine, command, match);
    engine.advance();
  }
  for (const command of commands) if (command.step === match.step) applyCommand(engine, command, match);
  return engine;
}

async function getMatch(id: string): Promise<Stored> {
  const [match] = await db.select().from(liveMatch).where(eq(liveMatch.id, id));
  if (!match) throw new GameError("Partida ao vivo não encontrada");
  return match;
}

async function persist(match: Stored, values: Partial<typeof liveMatch.$inferInsert>) {
  await db.update(liveMatch).set(values).where(eq(liveMatch.id, match.id));
}

async function finish(match: Stored, engine: DetailedMatch) {
  while (engine.advance());
  const result = engine.snapshot();
  const row = await loadCareer(match.homeUserId ?? match.awayUserId ?? "", match.careerId);
  const fixture = row.state.fixtures.find((item) => item.id === match.fixtureId);
  if (fixture && !fixture.s) {
    recordResult(WORLD, row.state, fixture, result);
    await saveCareer(row.ownerId, row);
  }
  await persist(match, { state: "finished", step: match.step, result, pausedByUserId: null });
  return result;
}

async function expireDisconnected(match: Stored): Promise<Stored> {
  if (match.state === "finished") return match;
  const now = Date.now();
  const presence = asPresence(match.presence);
  const timeout = match.state === "lobby" ? 60_000 : 30_000;
  const commands = asCommands(match.commands);
  let changed = false;
  for (const [side, userId] of [
    ["home", match.homeUserId],
    ["away", match.awayUserId],
  ] as const) {
    if (!userId || commands.some((command) => command.type === "ai" && command.payload === side)) continue;
    const seen = presence[userId]?.lastSeenAt;
    if (!seen || now - new Date(seen).getTime() <= timeout) continue;
    presence[userId] = { ...(presence[userId] ?? { connectedAt: seen, lastSeenAt: seen }), disconnectedAt: new Date(now).toISOString() };
    commands.push({ step: match.step, userId, type: "ai", payload: side, createdAt: new Date(now).toISOString() });
    changed = true;
  }
  if (!changed) return match;
  await persist(match, { presence, commands });
  const updated = { ...match, presence, commands };
  const engine = rebuild(updated);
  if (!updated.homeUserId || !updated.awayUserId || commands.filter((command) => command.type === "ai").length > 0) {
    const result = await finish(updated, engine);
    return { ...updated, state: "finished", result };
  }
  return updated;
}

export async function startLive(userId: string, careerId: string, fixtureId: string) {
  return withCareerLock(careerId, async () => {
    const row = await loadCareer(userId, careerId);
    if (row.state.multiplayer && !row.state.multiplayer.started) throw new GameError("A carreira multiplayer ainda está no lobby");
    const fixture = pendingTodayFixture(row.state, fixtureId, row.clubId);
    const members = await db.select().from(careerMember).where(eq(careerMember.careerId, careerId));
    const home = members.find((member) => member.clubId === fixture.home);
    const away = members.find((member) => member.clubId === fixture.away);
    if (!home || !away) throw new GameError("A partida ao vivo multiplayer exige dois técnicos humanos");
    if (home.readyFixtureId !== fixtureId || away.readyFixtureId !== fixtureId) throw new GameError("Aguarde ambos os técnicos marcarem que estão prontos");
    if (userId !== home.userId && userId !== away.userId) throw new GameError("Você não controla um clube desta partida");

    const [existing] = await db.select().from(liveMatch).where(and(eq(liveMatch.careerId, careerId), eq(liveMatch.fixtureId, fixtureId)));
    if (existing) {
      const engine = rebuild(existing);
      const side = sideFor(existing, userId)!;
      return { liveId: existing.id, initial: engine.snapshot(), manager: managerView(engine, side), state: existing.state };
    }

    const prepared = prepareMatch(WORLD, row.state, fixture, { manual: { home: true, away: true } });
    await saveCareer(userId, row);
    const now = new Date().toISOString();
    const presence: Presence = {
      [home.userId]: { connectedAt: now, lastSeenAt: now },
      [away.userId]: { connectedAt: now, lastSeenAt: now },
    };
    const id = randomUUID();
    await db.insert(liveMatch).values({
      id,
      careerId,
      fixtureId,
      state: "live",
      homeUserId: home.userId,
      awayUserId: away.userId,
      prepared,
      presence,
    });
    const engine = new DetailedMatch(prepared.home, prepared.away, prepared.seed, prepared.options);
    return { liveId: id, initial: engine.snapshot(), manager: managerView(engine, sideFor({ homeUserId: home.userId, awayUserId: away.userId } as Stored, userId)!), state: "live" as const };
  });
}

export async function getLive(userId: string, id: string) {
  const match = await getMatch(id);
  if (!sideFor(match, userId)) throw new GameError("Você não participa desta partida");
  const current = await expireDisconnected(match);
  const engine = rebuild(current);
  const side = sideFor(current, userId)!;
  return {
    id: current.id,
    state: current.state as LiveState,
    step: current.step,
    snapshot: current.result ?? engine.snapshot(),
    manager: managerView(engine, side),
    pausedByUserId: current.pausedByUserId,
    canResume: current.pausedByUserId === userId,
    presence: current.presence,
  };
}

export async function heartbeatLive(userId: string, id: string) {
  const match = await getMatch(id);
  if (!sideFor(match, userId)) throw new GameError("Você não participa desta partida");
  const presence = asPresence(match.presence);
  const now = new Date().toISOString();
  presence[userId] = { connectedAt: presence[userId]?.connectedAt ?? now, lastSeenAt: now };
  await persist(match, { presence });
  return { state: "ok" };
}

export async function pollLive(userId: string, id: string, from: number, minutes: number) {
  const match = await getMatch(id);
  if (!sideFor(match, userId)) throw new GameError("Você não participa desta partida");
  return withCareerLock(match.careerId, async () => {
    const current = await expireDisconnected(await getMatch(id));
    const engine = rebuild(current);
    if (current.state === "live") {
      for (let i = 0; i < Math.max(1, Math.min(30, minutes)) && !engine.isFinished; i++) engine.advance();
      const step = current.step + Math.max(1, Math.min(30, minutes));
      if (engine.isFinished) {
        const result = await finish({ ...current, step }, engine);
        return { plays: (result.plays ?? []).slice(Math.max(0, from)), finished: true, minute: 90, manager: managerView(engine, sideFor(current, userId)!), state: "finished" };
      }
      await persist(current, { step });
      current.step = step;
    }
    return { plays: engine.plays.slice(Math.max(0, from)), finished: current.state === "finished", minute: engine.currentMinute, manager: managerView(engine, sideFor(current, userId)!), state: current.state };
  });
}

async function command(userId: string, id: string, type: LiveCommand["type"], payload?: unknown) {
  const match = await getMatch(id);
  const side = sideFor(match, userId);
  if (!side) throw new GameError("Você não participa desta partida");
  if (match.state !== "live") throw new GameError("A partida não está em andamento");
  const engine = rebuild(match);
  const value = type === "tactics" ? sanitizeTactics(engine, side, payload as Tactics) : payload;
  if (type === "substitute") {
    const change = value as { outId: string; inId: string };
    const error = engine.userSubstitute(side, change.outId, change.inId);
    if (error) throw new GameError(error);
  }
  const commands = [...asCommands(match.commands), { step: match.step, userId, type, payload: value, createdAt: new Date().toISOString() } satisfies LiveCommand];
  await persist(match, { commands });
  return { manager: managerView(engine, side) };
}

export const liveSubstitute = (userId: string, id: string, outId: string, inId: string) => command(userId, id, "substitute", { outId, inId });
export const liveTactics = (userId: string, id: string, tactics: Tactics) => command(userId, id, "tactics", tactics);

export async function pauseLive(userId: string, id: string) {
  const match = await getMatch(id);
  if (!sideFor(match, userId)) throw new GameError("Você não participa desta partida");
  if (match.state !== "live") throw new GameError("A partida não está em andamento");
  await persist(match, { state: "paused", pausedByUserId: userId, commands: [...asCommands(match.commands), { step: match.step, userId, type: "pause", createdAt: new Date().toISOString() }] });
}

export async function resumeLive(userId: string, id: string) {
  const match = await getMatch(id);
  if (match.state !== "paused") throw new GameError("A partida não está pausada");
  if (match.pausedByUserId !== userId) throw new GameError("Somente quem pausou pode retomar a partida");
  await persist(match, { state: "live", pausedByUserId: null, commands: [...asCommands(match.commands), { step: match.step, userId, type: "resume", createdAt: new Date().toISOString() }] });
}

/** Compatibilidade com a tela antiga: encerra a sessão persistida imediatamente. */
export async function finishLive(userId: string, id: string) {
  const match = await getMatch(id);
  if (!sideFor(match, userId)) throw new GameError("Você não participa desta partida");
  return withCareerLock(match.careerId, async () => {
    const engine = rebuild(match);
    const result = await finish(match, engine);
    const row = await loadCareer(userId, match.careerId);
    return { result, state: careerView(row).state, version: row.version };
  });
}

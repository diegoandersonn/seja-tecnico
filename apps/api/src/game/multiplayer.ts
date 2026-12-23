import { and, eq } from "drizzle-orm";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { playableLeagueClubs } from "@seja/data";
import { db } from "../db";
import { career, careerInvite, careerMember, user } from "../db/schema";
import { GameError } from "./validate";
import { loadCareer, saveCareer, type CareerRow } from "./store";
import { managerState } from "@seja/engine/world/career";
import { closeClubNegotiations } from "@seja/engine/world/transfers";

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const isPendingClub = (clubId: string) => clubId.startsWith("__pending__");

/** Online = heartbeat recente (polling do painel/lobby atualiza lastSeenAt a cada chamada). */
const ONLINE_WINDOW_MS = 30_000;

/** Próxima partida ainda não jogada do clube: é para ela que o "pronto" vale. */
function nextPendingFixture(row: CareerRow, clubId: string) {
  return row.state.fixtures
    .filter((fixture) => !fixture.s && (fixture.home === clubId || fixture.away === clubId))
    .reduce<CareerRow["state"]["fixtures"][number] | undefined>((first, fixture) => (!first || fixture.date < first.date ? fixture : first), undefined);
}

export async function multiplayerInfo(userId: string, careerId: string) {
  const row = await loadCareer(userId, careerId);
  const now = new Date();
  await db
    .update(careerMember)
    .set({ lastSeenAt: now })
    .where(and(eq(careerMember.careerId, careerId), eq(careerMember.userId, userId)));
  const members = await db
    .select({ userId: careerMember.userId, clubId: careerMember.clubId, role: careerMember.role, readyFixtureId: careerMember.readyFixtureId, lastSeenAt: careerMember.lastSeenAt, name: user.name })
    .from(careerMember)
    .innerJoin(user, eq(user.id, careerMember.userId))
    .where(eq(careerMember.careerId, careerId));
  const taken = new Set(members.map((member) => member.clubId).filter((clubId) => !isPendingClub(clubId)));
  return {
    ownerId: row.ownerId,
    clubId: row.clubId,
    role: row.role,
    lobby: row.state.multiplayer,
    members: members.map((member) => {
      // o "pronto" de uma partida que já foi jogada não vale para a próxima
      const ready = !!member.readyFixtureId && member.readyFixtureId === nextPendingFixture(row, member.clubId)?.id;
      return {
        ...member,
        readyFixtureId: ready ? member.readyFixtureId : null,
        ready,
        online: member.lastSeenAt !== null && now.getTime() - new Date(member.lastSeenAt).getTime() < ONLINE_WINDOW_MS,
      };
    }),
    availableClubs: playableLeagueClubs(row.state.startYear).filter((clubId) => !taken.has(clubId)),
  };
}

export async function createInvite(userId: string, careerId: string) {
  const row = await loadCareer(userId, careerId);
  if (row.role !== "owner") throw new GameError("Somente o administrador pode criar convites");
  if (row.state.multiplayer?.started) throw new GameError("A carreira já foi iniciada e não aceita novos participantes");
  const token = randomBytes(24).toString("base64url");
  await db.insert(careerInvite).values({ id: randomUUID(), careerId, tokenHash: tokenHash(token), createdBy: userId });
  if (row.state.multiplayer && !row.state.multiplayer.inviteSent) {
    row.state.multiplayer.inviteSent = true;
    await saveCareer(userId, row);
  }
  return { token };
}

export async function startMultiplayerCareer(userId: string, careerId: string) {
  const row = await loadCareer(userId, careerId);
  if (row.role !== "owner") throw new GameError("Somente o administrador pode iniciar a carreira");
  if (!row.state.multiplayer) throw new GameError("Esta carreira não foi criada como multiplayer");
  if (!row.state.multiplayer.inviteSent) throw new GameError("Envie pelo menos um convite antes de iniciar a carreira");
  const members = await db.select().from(careerMember).where(eq(careerMember.careerId, careerId));
  if (members.some((member) => isPendingClub(member.clubId))) throw new GameError("Todos os técnicos precisam escolher um clube antes de iniciar");
  row.state.multiplayer.started = true;
  await saveCareer(userId, row);
  return row;
}

export async function selectLobbyClub(userId: string, careerId: string, clubId: string) {
  const row = await loadCareer(userId, careerId);
  if (!row.state.multiplayer || row.state.multiplayer.started || !isPendingClub(row.clubId)) throw new GameError("Seu clube não pode mais ser alterado");
  if (!playableLeagueClubs(row.state.startYear).includes(clubId)) throw new GameError("Clube inválido para esta temporada");
  try {
    await db.update(careerMember).set({ clubId }).where(and(eq(careerMember.careerId, careerId), eq(careerMember.userId, userId)));
  } catch {
    throw new GameError("Esse clube acabou de ser escolhido por outro técnico");
  }
  row.state.humanClubIds = [...new Set([...(row.state.humanClubIds ?? []), clubId])];
  managerState(row.state, clubId).userId = userId;
  await saveCareer(userId, row);
  return { clubId };
}

export async function removeLobbyMember(ownerId: string, careerId: string, memberId: string) {
  const row = await loadCareer(ownerId, careerId);
  if (row.role !== "owner") throw new GameError("Somente o administrador pode remover participantes");
  if (memberId === ownerId) throw new GameError("O administrador não pode remover a si mesmo");
  const [member] = await db
    .select({ clubId: careerMember.clubId })
    .from(careerMember)
    .where(and(eq(careerMember.careerId, careerId), eq(careerMember.userId, memberId)));
  if (!member) throw new GameError("Participante não encontrado");
  await db.delete(careerMember).where(and(eq(careerMember.careerId, careerId), eq(careerMember.userId, memberId)));
  if (!isPendingClub(member.clubId)) {
    closeClubNegotiations(row.state, member.clubId);
    row.state.humanClubIds = (row.state.humanClubIds ?? []).filter((clubId) => clubId !== member.clubId);
    delete row.state.managers?.[member.clubId];
    await saveCareer(ownerId, row);
  }
}

export async function inviteInfo(token: string) {
  const [invite] = await db.select({ careerId: careerInvite.careerId }).from(careerInvite).where(eq(careerInvite.tokenHash, tokenHash(token)));
  if (!invite) throw new GameError("Convite inválido ou expirado");
  const [row] = await db.select({ startYear: career.year, state: career.state }).from(career).where(eq(career.id, invite.careerId));
  if (!row) throw new GameError("Carreira não encontrada");
  if ((row.state as { multiplayer?: { started?: boolean } }).multiplayer?.started) {
    throw new GameError("Esta carreira já foi iniciada e não aceita novos participantes");
  }
  const members = await db.select({ clubId: careerMember.clubId }).from(careerMember).where(eq(careerMember.careerId, invite.careerId));
  const taken = new Set(members.map((member) => member.clubId).filter((clubId) => !isPendingClub(clubId)));
  return { careerId: invite.careerId, availableClubs: playableLeagueClubs(row.startYear).filter((clubId) => !taken.has(clubId)) };
}

export async function joinInvite(userId: string, token: string) {
  const invite = await inviteInfo(token);
  const existing = await db
    .select({ careerId: careerMember.careerId })
    .from(careerMember)
    .where(and(eq(careerMember.careerId, invite.careerId), eq(careerMember.userId, userId)));
  if (existing.length) throw new GameError("Você já participa desta carreira");

  try {
    await db.insert(careerMember).values({ careerId: invite.careerId, userId, clubId: `__pending__${userId}`, role: "member" });
  } catch {
    // O índice único (career_id, club_id) é a fonte de verdade contra duas abas
    // aceitando o mesmo convite no mesmo instante.
    throw new GameError("Esse clube acabou de ser escolhido por outro técnico");
  }
  return { careerId: invite.careerId };
}

/** Marca o técnico pronto para a partida informada; o administrador consulta esse estado antes de avançar. */
export async function setReady(userId: string, careerId: string, fixtureId: string, ready: boolean) {
  const row = await loadCareer(userId, careerId);
  const fixture = row.state.fixtures.find((item) => item.id === fixtureId && !item.s);
  if (!fixture || (fixture.home !== row.clubId && fixture.away !== row.clubId)) throw new GameError("Partida não encontrada para o seu clube");
  await db
    .update(careerMember)
    .set({ readyFixtureId: ready ? fixtureId : null })
    .where(and(eq(careerMember.careerId, careerId), eq(careerMember.userId, userId)));
}

export async function assertAdminCanAdvance(userId: string, row: CareerRow) {
  if (row.role !== "owner") throw new GameError("Somente o administrador pode avançar a rodada");
  const membersWithNames = await db
    .select({ userId: careerMember.userId, clubId: careerMember.clubId, name: user.name, readyFixtureId: careerMember.readyFixtureId })
    .from(careerMember)
    .innerJoin(user, eq(user.id, careerMember.userId))
    .where(eq(careerMember.careerId, row.id));
  const unfinished = row.state.fixtures.filter(
    (fixture) => !fixture.s && fixture.date <= row.state.date && (row.state.humanClubIds ?? [row.state.userClubId]).some((clubId) => fixture.home === clubId || fixture.away === clubId),
  );
  const waiting = membersWithNames.filter((member) => unfinished.some((fixture) => fixture.home === member.clubId || fixture.away === member.clubId));
  if (waiting.length) {
    throw new GameError(`Aguarde a finalização da partida de ${waiting.map((member) => member.name).join(", ")} antes de avançar.`);
  }
  // No multiplayer, todos os técnicos precisam estar prontos para o seu
  // próprio próximo jogo (contra humano OU contra a IA) antes de avançar.
  // Na carreira solo, o jogo contra a IA dispensa a confirmação.
  const humanClubs = new Set(membersWithNames.map((member) => member.clubId));
  const multiplayer = !!row.state.multiplayer?.started;
  const notReady: string[] = [];
  for (const member of membersWithNames) {
    const mine = nextPendingFixture(row, member.clubId);
    if (!mine) continue;
    const bothHuman = humanClubs.has(mine.home) && humanClubs.has(mine.away);
    if ((multiplayer || bothHuman) && member.readyFixtureId !== mine.id) notReady.push(member.name);
  }
  if (notReady.length) {
    throw new GameError(`Aguarde ${notReady.join(", ")} confirmar que está pronto para a próxima partida.`);
  }
}

import { z } from "zod";
import { Hono } from "hono";
import { auth } from "./auth";
import { applyAction, type Action } from "./game/actions";
import { finishLive, getLive, heartbeatLive, liveSubstitute, liveTactics, pauseLive, pollLive, resumeLive, startLive } from "./game/live";
import { CareerConflict, careerHead, careerView, createCareer, deleteCareer, loadCareer, saveCareer, withCareerLock } from "./game/store";
import { listCareers } from "./game/summary";
import { GameError } from "./game/validate";
import { assertAdminCanAdvance, createInvite, inviteInfo, joinInvite, multiplayerInfo, removeLobbyMember, selectLobbyClub, setReady, startMultiplayerCareer } from "./game/multiplayer";

type AuthUser = { id: string };

async function currentUser(request: Request): Promise<AuthUser | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user ? { id: session.user.id } : null;
}

const idSchema = z.string().uuid();
const actionSchema = z.object({ type: z.string().min(1), version: z.number().int().positive(), action: z.unknown() });

export const gameRoutes = new Hono<{ Variables: { user: AuthUser } }>();

gameRoutes.use("*", async (c, next) => {
  const user = await currentUser(c.req.raw);
  if (!user) return c.json({ error: "Não autenticado" }, 401);
  c.set("user", user);
  await next();
});

gameRoutes.get("/careers", async (c) => c.json({ careers: await listCareers(c.get("user").id) }));

gameRoutes.post("/careers", async (c) => {
  const input = z.object({ startYear: z.union([z.literal(2026), z.literal(2027)]), clubId: z.string().min(1).optional(), multiplayer: z.boolean().optional() }).parse(await c.req.json());
  const row = await createCareer(c.get("user").id, input.startYear, input.clubId, input.multiplayer);
  return c.json(row, 201);
});

gameRoutes.get("/careers/:id", async (c) => {
  const id = idSchema.parse(c.req.param("id"));
  const since = Number(c.req.query("since"));
  if (since && (await careerHead(c.get("user").id, id)).version === since) return c.body(null, 204);
  return c.json(careerView(await loadCareer(c.get("user").id, id)));
});

gameRoutes.delete("/careers/:id", async (c) => {
  await deleteCareer(c.get("user").id, idSchema.parse(c.req.param("id")));
  return c.body(null, 204);
});

gameRoutes.get("/careers/:id/multiplayer", async (c) => c.json(await multiplayerInfo(c.get("user").id, idSchema.parse(c.req.param("id")))));

gameRoutes.post("/careers/:id/invites", async (c) => {
  const careerId = idSchema.parse(c.req.param("id"));
  return c.json(await createInvite(c.get("user").id, careerId), 201);
});

gameRoutes.post("/careers/:id/multiplayer/start", async (c) =>
  c.json(careerView(await startMultiplayerCareer(c.get("user").id, idSchema.parse(c.req.param("id"))))),
);

gameRoutes.post("/careers/:id/multiplayer/club", async (c) => {
  const body = z.object({ clubId: z.string().min(1) }).parse(await c.req.json());
  return c.json(await selectLobbyClub(c.get("user").id, idSchema.parse(c.req.param("id")), body.clubId));
});

gameRoutes.delete("/careers/:id/multiplayer/members/:memberId", async (c) => {
  const id = idSchema.parse(c.req.param("id"));
  await withCareerLock(id, () => removeLobbyMember(c.get("user").id, id, c.req.param("memberId")));
  return c.body(null, 204);
});

gameRoutes.get("/invites/:token", async (c) => c.json(await inviteInfo(c.req.param("token"))));

gameRoutes.post("/invites/:token/join", async (c) => {
  return c.json(await joinInvite(c.get("user").id, c.req.param("token")));
});

gameRoutes.post("/careers/:id/fixtures/:fixtureId/ready", async (c) => {
  const body = z.object({ ready: z.boolean() }).parse(await c.req.json());
  await setReady(c.get("user").id, idSchema.parse(c.req.param("id")), c.req.param("fixtureId"), body.ready);
  return c.body(null, 204);
});

gameRoutes.post("/careers/:id/actions", async (c) => {
  const careerId = idSchema.parse(c.req.param("id"));
  const body = actionSchema.parse(await c.req.json());
  return withCareerLock(careerId, async () => {
    const row = await loadCareer(c.get("user").id, careerId);
    if (row.state.multiplayer && !row.state.multiplayer.started) {
      throw new GameError("A carreira multiplayer ainda está no lobby. Envie o convite e inicie a carreira.");
    }
    if (row.version !== body.version) throw new CareerConflict("A carreira foi alterada. Os dados serão atualizados.");
    const action = { ...(body.action as object), type: body.type } as Action;
    if (action.type === "advance") await assertAdminCanAdvance(c.get("user").id, row);
    if (row.role !== "owner" && (action.type === "advance" || action.type === "endSeason")) {
      throw new GameError("Somente o administrador pode executar esta ação");
    }
    const outcome = applyAction(row.state, action, row.clubId);
    await saveCareer(c.get("user").id, row);
    return c.json({ ...outcome, state: careerView(row).state, version: row.version });
  });
});

gameRoutes.post("/careers/:id/live", async (c) => {
  const body = z.object({ fixtureId: z.string().min(1) }).parse(await c.req.json());
  return c.json(await startLive(c.get("user").id, idSchema.parse(c.req.param("id")), body.fixtureId), 201);
});

gameRoutes.post("/careers/:id/live/:fixtureId/start", async (c) =>
  c.json(await startLive(c.get("user").id, idSchema.parse(c.req.param("id")), c.req.param("fixtureId")), 201),
);

gameRoutes.get("/live/:id", async (c) => c.json(await getLive(c.get("user").id, idSchema.parse(c.req.param("id")))));

gameRoutes.post("/live/:id/heartbeat", async (c) => c.json(await heartbeatLive(c.get("user").id, idSchema.parse(c.req.param("id")))));

gameRoutes.post("/live/:id/poll", async (c) => {
  const body = z.object({ from: z.number().int().min(0), minutes: z.number().int().min(1).max(30).default(1) }).parse(await c.req.json());
  return c.json(await pollLive(c.get("user").id, idSchema.parse(c.req.param("id")), body.from, body.minutes));
});

gameRoutes.post("/live/:id/substitute", async (c) => {
  const body = z.object({ outId: z.string().min(1), inId: z.string().min(1) }).parse(await c.req.json());
  return c.json(await liveSubstitute(c.get("user").id, idSchema.parse(c.req.param("id")), body.outId, body.inId));
});

gameRoutes.post("/live/:id/tactics", async (c) => {
  const body = z.object({ tactics: z.record(z.string(), z.unknown()) }).parse(await c.req.json());
  return c.json(await liveTactics(c.get("user").id, idSchema.parse(c.req.param("id")), body.tactics as never));
});

gameRoutes.post("/live/:id/pause", async (c) => {
  await pauseLive(c.get("user").id, idSchema.parse(c.req.param("id")));
  return c.body(null, 204);
});

gameRoutes.post("/live/:id/resume", async (c) => {
  await resumeLive(c.get("user").id, idSchema.parse(c.req.param("id")));
  return c.body(null, 204);
});

gameRoutes.post("/live/:id/finish", async (c) => c.json(await finishLive(c.get("user").id, idSchema.parse(c.req.param("id")))));

export function apiError(error: unknown) {
  if (error instanceof CareerConflict) return { status: 409 as const, message: error.message };
  if (error instanceof GameError || error instanceof z.ZodError) return { status: 400 as const, message: error instanceof GameError ? error.message : "Pedido inválido" };
  return null;
}

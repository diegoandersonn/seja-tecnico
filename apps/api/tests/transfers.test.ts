import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import type { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { WorldCareer } from "@seja/engine/world/types";
import { careerMember, user } from "../src/db/schema";
import { createCareer, loadCareer, saveCareer } from "../src/game/store";
import { apiError, gameRoutes } from "../src/routes";

vi.mock("../src/db", async () => ({ db: (await database()).db }));
vi.mock("../src/auth", () => ({
  auth: { api: { getSession: ({ headers }: { headers: Headers }) => {
    const id = headers.get("x-test-user");
    return id ? { user: { id } } : null;
  } } },
}));

const database = vi.hoisted(() => {
  let connection: Promise<{ client: PGlite; db: ReturnType<typeof drizzle> }> | undefined;
  return () => (connection ??= (async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const client = new PGlite();
    return { client, db: drizzle(client) };
  })());
});

beforeAll(async () => {
  const { db } = await database();
  await migrate(db, { migrationsFolder: "drizzle" });
  await db.insert(user).values(["seller", "buyer", "rival"].map((id) => ({ id, name: id, email: `${id}@example.test` })));
  gameRoutes.onError((error, context) => {
    const known = apiError(error);
    if (!known) throw error;
    return context.json({ error: known.message }, known.status);
  });
});

afterAll(async () => {
  const { client } = await database();
  await client.close();
});

it("entrega propostas apenas aos envolvidos e conclui somente um dos aceites concorrentes", async () => {
  const { db } = await database();
  const owner = await createCareer("seller", 2026, "flamengo");
  const clubs = { seller: "flamengo", buyer: "palmeiras", rival: "corinthians" };
  await db.insert(careerMember).values([
    { careerId: owner.id, userId: "buyer", clubId: clubs.buyer },
    { careerId: owner.id, userId: "rival", clubId: clubs.rival },
  ]);
  owner.state.humanClubIds = Object.values(clubs);
  owner.state.multiplayer = { inviteSent: true, started: true };
  await saveCareer("seller", owner);
  const target = owner.state.squads.flamengo.players.find((player) => player.position !== "GK")!;
  const path = `/careers/${owner.id}`;
  const action = (member: keyof typeof clubs, version: number, payload: { type: string } & Record<string, unknown>) =>
    gameRoutes.request(`${path}/actions`, {
      method: "POST", headers: { "content-type": "application/json", "x-test-user": member },
      body: JSON.stringify({ type: payload.type, version, action: payload }),
    });
  const get = async (member: keyof typeof clubs): Promise<{ state: WorldCareer; version: number }> =>
    (await gameRoutes.request(path, { headers: { "x-test-user": member } })).json();
  const propose = { type: "proposeTransfer", toClubId: clubs.seller, playerId: target.id, price: 2 };
  expect((await action("buyer", owner.version, propose)).status).toBe(200);
  const rival = await get("rival");
  expect(rival.state.transferOffers).toEqual([]);
  expect(rival.state.managers?.flamengo).toBeUndefined();
  expect((await action("rival", rival.version, { type: "respondTransfer", offerId: 1, action: "accept" })).status).toBe(400);
  expect((await action("rival", rival.version, propose)).status).toBe(200);
  expect((await get("buyer")).state.transferOffers?.map(({ id }) => id)).toEqual([1]);
  const seller = await get("seller");
  expect(seller.state.transferOffers).toHaveLength(2);

  const results = await Promise.all([1, 2].map((offerId) =>
    action("seller", seller.version, { type: "respondTransfer", offerId, action: "accept" }),
  ));
  expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
  const saved = await loadCareer("seller", owner.id);
  expect(saved.state.transfers?.map(({ playerId }) => playerId)).toEqual([target.id]);
  expect(saved.state.transferOffers?.map(({ status }) => status).sort()).toEqual(["cancelled", "completed"]);
});

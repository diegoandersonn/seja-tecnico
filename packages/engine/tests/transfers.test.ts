import { describe, expect, it } from "vitest";
import { createWorldCareer, managerState, sell, withManager, buy } from "@seja/engine/world/career";
import { generateSquad, type WorldData } from "@seja/engine/world/clubs";
import { applyTransferAction, auctionPrice, processTransferDays, reservedBudget, type TransferAction } from "@seja/engine/world/transfers";
import { playerValue } from "@seja/engine/career";
import type { ClubMeta } from "@seja/engine/world/types";

function setup(ids: string[] = ["seller", "buyer", "rival", "foreign"], controlled = ["seller", "buyer", "rival"]) {
  const clubs = Object.fromEntries(ids.map((id): [string, ClubMeta] => [id, {
    id, name: id, shortName: id, country: id === "foreign" ? "ENG" : "BRA",
    tier: "A", colors: { primary: "#222", secondary: "#fff" },
  }]));
  const squads = Object.fromEntries(ids.map((id) => {
    const team = generateSquad(clubs[id]);
    team.players.push({ ...team.players[4], id: `${id}-extra`, number: 90 });
    return [id, team];
  }));
  const world: WorldData = { clubs, squads, seasons: { 2026: { year: 2026, competitions: [] } } };
  const career = createWorldCareer(world, 2026, "seller", 812);
  career.humanClubIds = controlled;
  for (const id of controlled) managerState(career, id).budget = 20;
  const act = (club: string, action: TransferAction) => withManager(career, club, () => applyTransferAction(world, career, action));
  const advance = (to: string) => withManager(career, "seller", () => {
    const from = career.date;
    career.date = to;
    processTransferDays(world, career, from, to);
  });
  return { career, world, act, advance, target: career.squads.seller.players[4], exchange: career.squads.buyer?.players[4] };
}

describe("mercado de venda", () => {
  it("leiloa para um clube estrangeiro com vaga e preserva elenco e saldo se não houver comprador", () => {
    const { career, world, target } = setup();
    const foreign = career.squads.foreign;
    while (foreign.players.length < 32) foreign.players.push({ ...foreign.players[0], id: `reserve-${foreign.players.length}`, number: foreign.players.length + 1 });
    const budget = managerState(career, "seller").budget;
    const auction = () => withManager(career, "seller", () => sell(world, career, target.id));
    expect(auction()).toMatch(/Nenhum clube/);
    expect(career.squads.seller.players).toContainEqual(target);
    expect(managerState(career, "seller").budget).toBe(budget);
    foreign.players.pop();
    expect(auction()).toBeNull();
    expect(career.transfers?.[0]).toMatchObject({ playerId: target.id, to: "foreign", price: auctionPrice(target) });
    expect(managerState(career, "seller").budget).toBeCloseTo(budget + auctionPrice(target));
    expect(new Set(career.squads.foreign.players.map(({ number }) => number)).size).toBe(32);
  });

  it("encerra uma listagem ao cruzar o fechamento mesmo chegando em outra janela aberta", () => {
    const { career, target, act, advance } = setup();
    career.date = "2026-03-30";
    expect(act("seller", { type: "listPlayer", playerId: target.id })).toEqual({});
    advance("2026-07-08");
    expect(career.listings?.[target.id]).toBeUndefined();
    expect(career.listingNotices?.seller).toContain("2026-03-31");
    expect(career.transferOffers?.some((offer) => offer.origin === "listing" && offer.status === "pending")).toBe(false);
  });

  it("gera ofertas da lista por carência e respeita preço mínimo e disponibilidade", () => {
    const bots = Array.from({ length: 12 }, (_, i) => `bot-${i}`);
    const { career, target, act, advance } = setup(["seller", "buyer", ...bots], ["seller", "buyer"]);
    for (const id of bots) career.squads[id].players = career.squads[id].players.filter((p) => p.position !== target.position);
    expect(act("seller", { type: "listPlayer", playerId: target.id, minPrice: 999 })).toEqual({});
    advance("2026-02-01");
    expect(career.transferOffers?.some((offer) => offer.playerId === target.id)).toBe(false);
    expect(act("seller", { type: "listPlayer", playerId: target.id })).toEqual({});
    advance("2026-02-26");
    const listed = career.transferOffers?.filter((offer) => offer.playerId === target.id && offer.status === "pending") ?? [];
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.length).toBeLessThanOrEqual(3);
    expect(listed.every((offer) => offer.origin === "listing" && offer.price >= auctionPrice(target))).toBe(true);
    expect(act("seller", { type: "setNotForSale", playerId: target.id, value: true })).toEqual({});
    expect(career.listings?.[target.id]).toBeUndefined();
    expect(listed.every((offer) => offer.status !== "pending")).toBe(true);
    expect(act("buyer", { type: "proposeTransfer", toClubId: "seller", playerId: target.id, price: 9 }).error).toMatch(/não vendável/);
  });

  it("gera propostas espontâneas fora da janela com prêmio sobre a lista, quando há carência", () => {
    const bots = Array.from({ length: 12 }, (_, i) => `bot-${i}`);
    const { career, advance } = setup(["seller", "buyer", ...bots], ["seller", "buyer"]);
    for (const id of bots) career.squads[id].players = career.squads[id].players.filter((p) => p.position === "GK");
    career.date = "2026-08-31";
    const found: string[] = [];
    for (const date of ["2026-09-30", "2026-10-31", "2026-11-30", "2026-12-31"]) {
      advance(date);
      for (const offer of career.transferOffers ?? []) {
        if (offer.origin !== "unsolicited" || offer.sellerClubId !== "seller") continue;
        found.push(offer.playerId);
        const player = career.squads.seller.players.find((p) => p.id === offer.playerId)!;
        expect(offer.price).toBeGreaterThanOrEqual(Math.round(playerValue(player) * 1.15 * 10) / 10);
      }
    }
    expect(found.length).toBeGreaterThan(0);
  });
});

describe("negociação multiplayer", () => {
  it("alterna as três rodadas e conclui uma troca sem dinheiro, mesmo com 18 jogadores em cada clube", () => {
    const { career, act, target, exchange } = setup();
    career.squads.seller.players.pop();
    career.squads.buyer.players.pop();
    const terms = { toClubId: "seller", playerId: target.id, price: 5, playersIn: [exchange.id] };
    expect(act("buyer", { type: "proposeTransfer", ...terms })).toEqual({});
    expect(act("rival", { type: "proposeTransfer", ...terms, playersIn: [] })).toEqual({});
    expect(act("rival", { type: "respondTransfer", offerId: 1, action: "accept" }).error).toBeTruthy();
    expect(act("seller", { type: "respondTransfer", offerId: 1, action: "counter", counterPrice: 6, counterPlayersIn: [exchange.id] })).toEqual({});
    expect(act("buyer", { type: "respondTransfer", offerId: 1, action: "counter", counterPrice: 0, counterPlayersIn: [exchange.id] })).toEqual({});
    expect(act("seller", { type: "respondTransfer", offerId: 1, action: "counter", counterPrice: 4 }).error).toMatch(/três rodadas/);
    expect(act("seller", { type: "respondTransfer", offerId: 1, action: "accept" })).toEqual({});
    expect(act("seller", { type: "respondTransfer", offerId: 2, action: "accept" }).error).toBeTruthy();
    expect(career.transferOffers?.map(({ status }) => status)).toEqual(["completed", "cancelled"]);
    expect(career.squads.seller.players.some((p) => p.id === exchange.id)).toBe(true);
    expect(career.squads.buyer.players.some((p) => p.id === target.id)).toBe(true);
    expect(career.transfers).toHaveLength(1);
    expect(career.transfers?.[0].exchange).toEqual([exchange.name]);
  });

  it("reserva orçamento e executa na abertura, preservando o acordo se o jogador for marcado depois", () => {
    const { career, world, act, advance, target } = setup();
    career.date = "2026-04-02";
    expect(act("buyer", { type: "proposeTransfer", toClubId: "seller", playerId: target.id, price: 19 })).toEqual({});
    expect(act("seller", { type: "respondTransfer", offerId: 1, action: "accept" })).toEqual({});
    expect(reservedBudget(career, "buyer")).toBe(19);
    expect(career.transfers).toBeUndefined();
    const candidate = career.squads.foreign.players[4];
    const purchase = () => withManager(career, "buyer", () => buy(world, career, { clubId: "foreign", player: candidate, price: 2 }));
    expect(act("seller", { type: "setNotForSale", playerId: target.id, value: true })).toEqual({});
    career.date = "2026-07-01";
    expect(purchase()).toMatch(/orçamento/i);
    career.date = "2026-04-02";
    advance("2026-07-08");
    expect(reservedBudget(career, "buyer")).toBe(0);
    expect(managerState(career, "buyer").budget).toBe(1);
    expect(managerState(career, "seller").budget).toBe(39);
    expect(career.transfers?.[0]).toMatchObject({ date: "2026-07-01", playerId: target.id });
    expect(career.notForSale?.includes(target.id)).toBe(false);
  });

  it("cancela o acordo e devolve a reserva se os elencos não comportam mais o negócio", () => {
    const { career, act, advance, target } = setup();
    career.date = "2026-04-02";
    act("buyer", { type: "proposeTransfer", toClubId: "seller", playerId: target.id, price: 10 });
    act("seller", { type: "respondTransfer", offerId: 1, action: "accept" });
    career.squads.seller.players.pop();
    advance("2026-07-08");
    expect(career.transferOffers?.[0]).toMatchObject({ status: "cancelled", reason: expect.stringContaining("18 jogadores") });
    expect(reservedBudget(career, "buyer")).toBe(0);
    expect(managerState(career, "buyer").budget).toBe(20);
    expect(career.transfers).toBeUndefined();
  });
});

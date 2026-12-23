import { playerValue } from "../career";
import { autoLineup, isValidLineup, overall } from "../ratings";
import { createRng } from "../rng";
import { emptyStatus, seasonRng } from "../season";
import type { Player, TeamData } from "../types";
import { isTransferWindowOpen, managerState, news, recordTransfer } from "./career";
import { squadOf, type WorldData } from "./clubs";
import { addDays } from "./dates";
import type { TransferOffer, WorldCareer } from "./types";

export type TransferAction =
  | { type: "listPlayer"; playerId: string; minPrice?: number }
  | { type: "unlistPlayer"; playerId: string }
  | { type: "setNotForSale"; playerId: string; value: boolean }
  | { type: "respondOffer"; offerId: number; action: "accept" | "reject" }
  | { type: "proposeTransfer"; playerId: string; toClubId: string; price: number; playersIn?: string[] }
  | { type: "respondTransfer"; offerId: number; action: "accept" | "reject" }
  | { type: "respondTransfer"; offerId: number; action: "counter"; counterPrice: number; counterPlayersIn?: string[] }
  | { type: "withdrawTransfer"; offerId: number };

const roundMoney = (value: number) => Math.round(value * 10) / 10;
export const auctionPrice = (player: Player) => roundMoney(playerValue(player) * 0.75);
const humans = (c: WorldCareer) => c.humanClubIds ?? [c.userClubId];
const offers = (c: WorldCareer) => c.transferOffers ?? [];
const includesPlayer = (offer: TransferOffer, id: string) => offer.playerId === id || offer.playersIn.includes(id);
const involved = (offer: TransferOffer, clubId: string) => offer.sellerClubId === clubId || offer.buyerClubId === clubId;
export const isCommitted = (c: WorldCareer, id: string) => offers(c).some((offer) => offer.status === "scheduled" && includesPlayer(offer, id));

export function reservedBudget(c: WorldCareer, clubId = c.userClubId) {
  return roundMoney(offers(c).reduce((sum, offer) => offer.status === "scheduled" && offer.buyerClubId === clubId ? sum + offer.price : sum, 0));
}

function rosterError(players: Player[]) {
  if (players.length < 18) return "O elenco precisa manter pelo menos 18 jogadores";
  if (players.filter((p) => p.position === "GK").length < 2) return "O elenco precisa manter pelo menos 2 goleiros";
  if (players.length > 32) return "Elenco cheio (máximo 32)";
  return null;
}

function updateOffer(offer: TransferOffer, date: string, status: TransferOffer["status"], reason?: string) {
  Object.assign(offer, { date, status, reason });
}

function removeListing(c: WorldCareer, id: string, date: string, status: "withdrawn" | "expired" = "withdrawn") {
  delete c.listings?.[id];
  for (const offer of offers(c)) {
    if (offer.status === "pending" && offer.origin === "listing" && offer.playerId === id) updateOffer(offer, date, status);
  }
}

function clearCompetingOffers(c: WorldCareer, ids: string[], date: string, accepted?: TransferOffer) {
  for (const id of ids) removeListing(c, id, date);
  for (const offer of offers(c)) {
    if (offer !== accepted && offer.status === "pending" && ids.some((id) => includesPlayer(offer, id))) {
      updateOffer(offer, date, "cancelled", "Jogador comprometido com outro negócio");
    }
  }
}

export function closeClubNegotiations(c: WorldCareer, clubId: string) {
  for (const [id, listing] of Object.entries(c.listings ?? {})) {
    if (listing.clubId === clubId) removeListing(c, id, c.date);
  }
  for (const offer of offers(c)) {
    if (involved(offer, clubId) && (offer.status === "pending" || offer.status === "scheduled")) {
      updateOffer(offer, c.date, "cancelled", "O comando de um dos clubes mudou");
    }
  }
  const formerSquad = new Set(c.squads[clubId]?.players.map((player) => player.id));
  c.notForSale = c.notForSale?.filter((id) => !formerSquad.has(id));
}

function availablePlayer(c: WorldCareer, id: string) {
  if (isCommitted(c, id)) return "Jogador comprometido com um acordo agendado";
  if (c.notForSale?.includes(id)) return "Jogador marcado como não vendável";
  return null;
}

function movePlayers(team: TeamData, outgoing: Player[], incoming: Player[]) {
  const players = team.players.filter((p) => !outgoing.some((out) => out.id === p.id));
  const used = new Set(players.map((p) => p.number));
  for (const player of incoming) {
    let number = player.number;
    if (number < 1 || number > 99 || used.has(number)) {
      number = Array.from({ length: 99 }, (_, i) => i + 1).find((candidate) => !used.has(candidate))!;
    }
    used.add(number);
    players.push({ ...player, number });
  }
  const updated = { ...team, players };
  return isValidLineup(updated, updated.tactics, updated.lineup)
    ? updated
    : { ...updated, lineup: autoLineup(updated, updated.tactics.formation) };
}

function repairPlans(c: WorldCareer, team: TeamData) {
  const manager = humans(c).includes(team.id) ? managerState(c, team.id) : undefined;
  if (!manager) return;
  const active = team.id === c.userClubId ? c : manager;
  for (const plan of [...(active.tacticSets ?? []), active.matchPlan]) {
    if (plan && !isValidLineup(team, plan.tactics, plan.lineup)) plan.lineup = autoLineup(team, plan.tactics.formation);
  }
}

function moveStatus(c: WorldCareer, from: TeamData, to: TeamData, players: Player[]) {
  if (!players.length || !c.status[from.id]) return;
  const source = c.status[from.id];
  const target = (c.status[to.id] ??= emptyStatus(to));
  for (const kind of ["condition", "injured", "yellows", "suspended"] as const) {
    for (const key of Object.keys(source[kind])) {
      if (!players.some((player) => key === player.id || key.endsWith(`|${player.id}`))) continue;
      target[kind][key] = source[kind][key];
      delete source[kind][key];
    }
  }
}

type Deal = Pick<TransferOffer, "sellerClubId" | "buyerClubId" | "playerId" | "playersIn" | "price" | "origin">;

function settle(world: WorldData, c: WorldCareer, deal: Deal, date: string, mode: "check" | "complete" | "scheduled") {
  const { sellerClubId, buyerClubId, playerId, playersIn, price } = deal;
  const humanBuyer = deal.origin === "human";
  if (!humans(c).includes(sellerClubId) || humans(c).includes(buyerClubId) !== humanBuyer) {
    return "O comando de um dos clubes mudou";
  }
  const seller = squadOf(world, c, sellerClubId);
  const buyer = squadOf(world, c, buyerClubId);
  const player = seller.players.find((p) => p.id === playerId);
  const exchange = buyer.players.filter((p) => playersIn.includes(p.id));
  if (!player || exchange.length !== playersIn.length) return "Um jogador não pertence mais ao clube da proposta";
  const nextSeller = movePlayers(seller, [player], exchange);
  const nextBuyer = movePlayers(buyer, exchange, [player]);
  const sellerError = rosterError(nextSeller.players);
  if (sellerError) return `${seller.name}: ${sellerError}`;
  const buyerError = humanBuyer ? rosterError(nextBuyer.players) : nextBuyer.players.length > 32 ? "Elenco cheio (máximo 32)" : null;
  if (buyerError) return `${buyer.name}: ${buyerError}`;
  const sellerFunds = sellerClubId === c.userClubId ? c : managerState(c, sellerClubId);
  const buyerFunds = humanBuyer ? (buyerClubId === c.userClubId ? c : managerState(c, buyerClubId)) : undefined;
  if (buyerFunds) {
    const reserved = reservedBudget(c, buyerClubId) - (mode === "scheduled" ? price : 0);
    if (price > roundMoney(buyerFunds.budget - reserved)) return `${buyer.name}: orçamento disponível insuficiente`;
  }
  if (mode === "check") return null;

  sellerFunds.budget = roundMoney(sellerFunds.budget + price);
  if (buyerFunds) buyerFunds.budget = roundMoney(buyerFunds.budget - price);
  moveStatus(c, seller, nextBuyer, [player]);
  moveStatus(c, buyer, nextSeller, exchange);
  c.squads[sellerClubId] = nextSeller;
  c.squads[buyerClubId] = nextBuyer;
  repairPlans(c, nextSeller);
  repairPlans(c, nextBuyer);
  c.notForSale = c.notForSale?.filter((id) => id !== playerId && !playersIn.includes(id));
  recordTransfer(c, { date, playerId, playerName: player.name, position: player.position, from: sellerClubId, to: buyerClubId, price, exchange: exchange.map((p) => p.name) });
  news(c, `${player.name} vai do ${seller.name} para o ${buyer.name} por ${price} mi${exchange.length ? ` + ${exchange.map((p) => p.name).join(", ")}` : ""}.`, date);
  return null;
}

function aiBuyers(world: WorldData, c: WorldCareer) {
  const controlled = new Set(humans(c));
  return [...new Set([...Object.keys(world.squads), ...Object.keys(c.squads)])]
    .filter((id) => world.clubs[id] && !controlled.has(id))
    .map((id) => squadOf(world, c, id))
    .filter((team) => team.players.length < 32);
}

export function auctionPlayer(world: WorldData, c: WorldCareer, id: string) {
  if (!isTransferWindowOpen(c.date)) return "A janela de transferências está fechada";
  const seller = squadOf(world, c, c.userClubId);
  const player = seller.players.find((p) => p.id === id);
  if (!player) return "Jogador não encontrado";
  const blocked = availablePlayer(c, id) ?? rosterError(seller.players.filter((p) => p.id !== id));
  if (blocked) return blocked;
  const buyers = aiBuyers(world, c);
  if (!buyers.length) return "Nenhum clube de IA tem vaga para contratar o jogador";
  const buyer = buyers[Math.floor(seasonRng(c)() * buyers.length)];
  const error = settle(world, c, { sellerClubId: seller.id, buyerClubId: buyer.id, playerId: id, playersIn: [], price: auctionPrice(player), origin: "listing" }, c.date, "complete");
  if (!error) clearCompetingOffers(c, [id], c.date);
  return error;
}

function exchangeNames(world: WorldData, c: WorldCareer, deal: Deal) {
  if (!deal.playersIn.length) return undefined;
  return squadOf(world, c, deal.buyerClubId).players
    .filter((player) => deal.playersIn.includes(player.id))
    .map((player) => player.name);
}

function addOffer(world: WorldData, c: WorldCareer, deal: Deal, playerName: string, date: string) {
  const id = (c.transferOfferSequence ?? 0) + 1;
  c.transferOfferSequence = id;
  (c.transferOffers ??= []).push({
    ...deal, id, playerName, exchangeNames: exchangeNames(world, c, deal), date, status: "pending", round: 1,
    turnClubId: deal.sellerClubId, expiresDate: addDays(date, 10),
  });
}

function nextWindow(date: string) {
  const year = Number(date.slice(0, 4));
  return date < `${year}-07-01` ? `${year}-07-01` : `${year + 1}-01-01`;
}

function termsError(world: WorldData, c: WorldCareer, deal: Deal) {
  if (!Number.isFinite(deal.price) || deal.price < 0 || deal.price > 1_000_000 || (!deal.price && !deal.playersIn.length)) {
    return "Informe um valor positivo ou inclua jogadores na troca";
  }
  const buyer = squadOf(world, c, deal.buyerClubId);
  if (new Set(deal.playersIn).size !== deal.playersIn.length || deal.playersIn.some((id) => !buyer.players.some((p) => p.id === id))) {
    return "Os jogadores da troca devem pertencer ao comprador e não podem se repetir";
  }
  for (const id of [deal.playerId, ...deal.playersIn]) {
    const error = availablePlayer(c, id);
    if (error) return error;
  }
  return null;
}

export function applyTransferAction(world: WorldData, c: WorldCareer, action: TransferAction): { error?: string; notice?: string } {
  const me = c.userClubId;
  const date = c.date;
  switch (action.type) {
    case "listPlayer":
    case "unlistPlayer":
    case "setNotForSale": {
      const team = squadOf(world, c, me);
      if (!team.players.some((p) => p.id === action.playerId)) return { error: "Jogador não encontrado" };
      const id = action.playerId;
      if (action.type === "unlistPlayer") removeListing(c, id, date);
      else if (action.type === "setNotForSale") {
        const marked = new Set(c.notForSale);
        if (action.value) {
          marked.add(id);
          removeListing(c, id, date);
          for (const offer of offers(c)) {
            if (offer.status === "pending" && includesPlayer(offer, id)) updateOffer(offer, date, "cancelled", "Jogador marcado como não vendável");
          }
        } else marked.delete(id);
        c.notForSale = [...marked];
      } else {
        if (!isTransferWindowOpen(date)) return { error: "A janela de transferências está fechada" };
        const error = availablePlayer(c, id) ?? rosterError(team.players.filter((p) => p.id !== id));
        if (error) return { error };
        const windowEnd = `${date.slice(0, 4)}-${date.slice(5) < "07" ? "03-31" : "08-31"}`;
        (c.listings ??= {})[id] = { clubId: me, windowEnd, minPrice: action.minPrice };
      }
      return {};
    }
    case "proposeTransfer": {
      const sellerId = action.toClubId;
      if (sellerId === me || !humans(c).includes(sellerId)) return { error: "Escolha um clube de outro técnico" };
      const player = squadOf(world, c, sellerId).players.find((p) => p.id === action.playerId);
      if (!player) return { error: "Jogador não encontrado" };
      const active = offers(c).filter((offer) => offer.buyerClubId === me && offer.origin === "human");
      if (active.filter((offer) => offer.status === "pending").length >= 10) return { error: "Limite de propostas enviadas em aberto atingido" };
      if (active.some((offer) => offer.playerId === player.id && offer.sellerClubId === sellerId &&
        (offer.status === "pending" || (["rejected", "expired", "withdrawn"].includes(offer.status) && date < addDays(offer.date, 15))))) {
        return { error: "Já existe uma proposta aberta ou ainda não passaram 15 dias desde o encerramento" };
      }
      const deal: Deal = { playerId: player.id, sellerClubId: sellerId, buyerClubId: me, price: roundMoney(action.price), playersIn: action.playersIn ?? [], origin: "human" };
      const error = termsError(world, c, deal);
      if (error) return { error };
      addOffer(world, c, deal, player.name, date);
      return {};
    }
    default: {
      const offer = offers(c).find((item) => item.id === action.offerId && involved(item, me));
      if (!offer || offer.status !== "pending" || date >= offer.expiresDate) return { error: "Proposta indisponível" };
      if ((action.type === "respondOffer") === (offer.origin === "human")) return { error: "Resposta incompatível com a proposta" };
      if (action.type === "withdrawTransfer") {
        if (offer.turnClubId === me) return { error: "Só quem enviou os termos atuais pode retirar a proposta" };
        updateOffer(offer, date, "withdrawn");
        return {};
      }
      if (offer.turnClubId !== me) return { error: "A proposta aguarda resposta do outro clube" };
      if (action.action === "reject") {
        updateOffer(offer, date, "rejected");
        return {};
      }
      if (action.action === "counter") {
        if (offer.round >= 3) return { error: "Limite de três rodadas atingido" };
        const terms = { price: roundMoney(action.counterPrice), playersIn: action.counterPlayersIn ?? [] };
        const error = termsError(world, c, { ...offer, ...terms });
        if (error) return { error };
        Object.assign(offer, terms, {
          exchangeNames: exchangeNames(world, c, { ...offer, ...terms }),
          round: offer.round + 1, date, expiresDate: addDays(date, 10),
          turnClubId: me === offer.sellerClubId ? offer.buyerClubId : offer.sellerClubId,
        });
        return {};
      }
      const immediate = isTransferWindowOpen(date);
      if (!immediate && offer.origin === "listing") return { error: "A janela de transferências está fechada" };
      const error = settle(world, c, offer, date, immediate ? "complete" : "check");
      if (error) {
        updateOffer(offer, date, "rejected", error);
        return { notice: error };
      }
      updateOffer(offer, date, immediate ? "completed" : "scheduled");
      if (!immediate) offer.scheduledDate = nextWindow(date);
      clearCompetingOffers(c, [offer.playerId, ...offer.playersIn], date, offer);
      return {};
    }
  }
}

export function processTransferDays(world: WorldData, c: WorldCareer, from: string, to: string) {
  if (from >= to) return;
  const controlled = new Set(humans(c));
  const controlledPlayers = new Set([...controlled].flatMap((id) => squadOf(world, c, id).players.map((player) => player.id)));
  c.notForSale = c.notForSale?.filter((id) => controlledPlayers.has(id));
  let buyers = aiBuyers(world, c);
  for (let date = addDays(from, 1); date <= to; date = addDays(date, 1)) {
    const rng = createRng(c.seed ^ Number(date.replaceAll("-", "")));
    const windowOpen = isTransferWindowOpen(date);
    for (const [id, listing] of Object.entries(c.listings ?? {})) {
      if (!controlled.has(listing.clubId) || !c.squads[listing.clubId]?.players.some((p) => p.id === id)) removeListing(c, id, date);
      else if (date > listing.windowEnd) {
        removeListing(c, id, date, "expired");
        (c.listingNotices ??= {})[listing.clubId] = `A janela fechou em ${listing.windowEnd}. Os anúncios foram encerrados.`;
      }
    }
    for (const offer of offers(c)) {
      if (offer.status === "pending") {
        if (date >= offer.expiresDate) updateOffer(offer, date, "expired");
        else if (!controlledPlayers.has(offer.playerId) || offer.playersIn.some((id) => !controlledPlayers.has(id))) {
          updateOffer(offer, date, "cancelled", "Um jogador não pertence mais ao elenco da proposta");
        }
      }
      if (offer.status !== "scheduled" || !windowOpen || !offer.scheduledDate || date < offer.scheduledDate) continue;
      const error = settle(world, c, offer, date, "scheduled");
      updateOffer(offer, date, error ? "cancelled" : "completed", error ?? undefined);
      if (!error && offer.origin !== "human") buyers = aiBuyers(world, c);
    }
    for (const clubId of controlled) {
      const team = squadOf(world, c, clubId);
      if (team.players.length <= 18) continue;
      const pending = offers(c).filter((offer) => offer.sellerClubId === clubId && offer.status === "pending");
      for (const player of team.players) {
        const listing = c.listings?.[player.id];
        if (availablePlayer(c, player.id)) continue;
        if (player.position === "GK" && team.players.filter((p) => p.position === "GK").length <= 2) continue;
        const origin = listing ? "listing" : "unsolicited";
        const chance = listing ? 0.38 : windowOpen ? 0.009 : 0.0018;
        if (rng() >= chance || (!listing && pending.some((offer) => offer.origin === origin && offer.playerId === player.id))) continue;
        const eligible = buyers.filter((buyer) => {
          const position = buyer.players.filter((p) => p.position === player.position);
          const target = player.position === "CB" || player.position === "CM" ? 3 : 2;
          return position.length < target && (listing || !position.length || overall(player) > Math.min(...position.map(overall))) &&
            !pending.some((offer) => offer.playerId === player.id && offer.buyerClubId === buyer.id);
        });
        if (rng() >= 1 - Math.exp(-eligible.length / 12)) continue;
        const buyer = eligible[Math.floor(rng() * eligible.length)];
        const price = roundMoney(playerValue(player) * ((listing ? 0.95 : 1.15) + rng() * 0.15));
        if (price < (listing?.minPrice ?? 0)) continue;
        const previous = pending.filter((offer) => offer.playerId === player.id && offer.origin === "listing");
        if (previous.length >= 3) updateOffer(previous[0], date, "expired", "Substituída por uma oferta mais recente");
        addOffer(world, c, { playerId: player.id, sellerClubId: clubId, buyerClubId: buyer.id, price, playersIn: [], origin }, player.name, date);
      }
    }
  }
  c.transferOffers = offers(c).filter((offer) => offer.status === "pending" || offer.status === "scheduled" || offer.date >= addDays(to, -30));
}

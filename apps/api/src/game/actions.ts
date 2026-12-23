import type { MatchResult, MatchOptions, MatchSetup, SetPieceTakers, SimulationMode, Side, Tactics } from "@seja/engine";
import { squadOf } from "@seja/engine/world/clubs";
import { advance, buy, endSeason, marketList, prepareMatch, recordResult, sell, simulateUserFixture, withManager } from "@seja/engine/world/career";
import type { WorldCareer } from "@seja/engine/world/types";
import { applyTransferAction, type TransferAction } from "@seja/engine/world/transfers";
import { WORLD } from "@seja/data";
import { z } from "zod";
import { GameError, sanitizeSetPieces, sanitizeTeamChoice } from "./validate";

/** Ações que o site pode pedir. Cada uma é executada e validada aqui, no servidor. */
export type Action =
  | TransferAction
  | { type: "advance" }
  | { type: "simulate"; fixtureId: string; mode?: SimulationMode }
  | { type: "endSeason" }
  | { type: "setTeam"; tactics: Tactics; lineup: string[]; setPieces?: SetPieceTakers }
  | { type: "setNumber"; playerId: string; number: number }
  | { type: "buy"; playerId: string; clubId: string }
  | { type: "sell"; playerId: string }
  | { type: "setTacticSets"; sets: { name: string; tactics: Tactics; lineup: string[] }[]; activeSet: number; apply?: boolean }
  | { type: "setMatchPlan"; plan: { fixtureId: string; tactics: Tactics; lineup: string[] } | null }
  | { type: "prepareLive"; fixtureId: string }
  | { type: "recordDetailedResult"; fixtureId: string; result: MatchResult };

export interface PreparedMatch {
  home: MatchSetup;
  away: MatchSetup;
  options: MatchOptions;
  seed: number;
}

export interface ActionOutcome {
  notice?: string;
  /** resultado de uma partida simulada (com os lances, para a animação) */
  result?: MatchResult;
  /** jogo do usuário que ficou pendente depois de avançar */
  userFixtureId?: string;
  seasonOver?: boolean;
  /** setup para a animação ao vivo rodar no navegador (carreira solo contra a IA) */
  prepared?: PreparedMatch;
}

const playerId = z.string().min(1);
const offerId = z.number().int().positive();
const price = z.number().min(0).max(1_000_000);
const playersIn = z.array(playerId).max(32).optional();
const transferActionSchema = z.union([
  z.object({ type: z.literal("listPlayer"), playerId, minPrice: price.optional() }),
  z.object({ type: z.literal("unlistPlayer"), playerId }),
  z.object({ type: z.literal("setNotForSale"), playerId, value: z.boolean() }),
  z.object({ type: z.literal("proposeTransfer"), playerId, toClubId: z.string().min(1), price, playersIn }),
  z.object({ type: z.literal("respondOffer"), offerId, action: z.enum(["accept", "reject"]) }),
  z.object({ type: z.literal("respondTransfer"), offerId, action: z.enum(["accept", "reject"]) }),
  z.object({ type: z.literal("respondTransfer"), offerId, action: z.literal("counter"), counterPrice: price, counterPlayersIn: playersIn }),
  z.object({ type: z.literal("withdrawTransfer"), offerId }),
]);

/** Jogo do usuário marcado para hoje e ainda não disputado. */
export function pendingTodayFixture(c: WorldCareer, fixtureId: string, clubId = c.userClubId) {
  const f = c.fixtures.find((x) => x.id === fixtureId);
  if (!f || (f.home !== clubId && f.away !== clubId)) throw new GameError("Jogo não encontrado");
  if (f.s) throw new GameError("Esse jogo já foi disputado");
  if (f.date !== c.date) throw new GameError("Esse jogo não é hoje: avance o calendário até ele");
  return f;
}

export function applyAction(c: WorldCareer, a: Action, clubId = c.userClubId): ActionOutcome {
  return withManager(c, clubId, () => applyManagerAction(c, a, clubId));
}

function applyManagerAction(c: WorldCareer, a: Action, me: string): ActionOutcome {
  switch (a.type) {
    case "advance": {
      const r = advance(WORLD, c);
      return { userFixtureId: r.userFixture?.id, seasonOver: r.seasonOver };
    }
    case "simulate": {
      const f = pendingTodayFixture(c, a.fixtureId, me);
      return { result: simulateUserFixture(WORLD, c, f, a.mode ?? "detailed") };
    }
    case "endSeason": {
      if (!c.comps.every((x) => x.done)) throw new GameError("A temporada ainda não acabou");
      endSeason(WORLD, c, WORLD.seasons[c.startYear]);
      return {};
    }
    case "setTeam": {
      const team = squadOf(WORLD, c, me);
      const { tactics, lineup } = sanitizeTeamChoice(team, a.tactics, a.lineup);
      c.squads[me] = { ...team, tactics, lineup, setPieces: a.setPieces === undefined ? team.setPieces : sanitizeSetPieces(team, a.setPieces) };
      const sets = c.tacticSets;
      const i = c.activeSet ?? 0;
      if (sets?.[i]) sets[i] = { ...sets[i], tactics, lineup };
      return {};
    }
    case "setNumber": {
      if (!Number.isInteger(a.number) || a.number < 1 || a.number > 99) throw new GameError("Número de camisa inválido");
      const team = structuredClone(squadOf(WORLD, c, me));
      const self = team.players.find((x) => x.id === a.playerId);
      if (!self) throw new GameError("Jogador não encontrado");
      const other = team.players.find((x) => x.number === a.number && x.id !== self.id);
      if (other) other.number = self.number;
      self.number = a.number;
      c.squads[me] = team;
      return {};
    }
    case "buy": {
      // o preço vem do servidor, nunca do pedido
      const offer = marketList(WORLD, c).find((o) => o.player.id === a.playerId && o.clubId === a.clubId);
      if (!offer) throw new GameError("Jogador não está à venda");
      const err = buy(WORLD, c, offer);
      if (err) throw new GameError(err);
      return {};
    }
    case "sell": {
      const err = sell(WORLD, c, a.playerId);
      if (err) throw new GameError(err);
      return {};
    }
    case "listPlayer":
    case "unlistPlayer":
    case "setNotForSale":
    case "respondOffer":
    case "proposeTransfer":
    case "respondTransfer":
    case "withdrawTransfer": {
      const { error, notice } = applyTransferAction(WORLD, c, transferActionSchema.parse(a));
      if (error) throw new GameError(error);
      return { notice };
    }
    case "setTacticSets": {
      if (!Array.isArray(a.sets) || !a.sets.length || a.sets.length > 5) throw new GameError("Use de 1 a 5 planos");
      const team = squadOf(WORLD, c, me);
      c.tacticSets = a.sets.map((s, i) => ({ name: String(s.name ?? `Plano ${i + 1}`).slice(0, 24), ...sanitizeTeamChoice(team, s.tactics, s.lineup) }));
      c.activeSet = Math.max(0, Math.min(c.tacticSets.length - 1, Number(a.activeSet) || 0));
      if (a.apply) {
        const s = c.tacticSets[c.activeSet];
        c.squads[me] = { ...team, tactics: s.tactics, lineup: s.lineup };
      }
      return {};
    }
    case "setMatchPlan": {
      if (!a.plan) {
        delete c.matchPlan;
        return {};
      }
      const f = c.fixtures.find((x) => x.id === a.plan!.fixtureId);
      if (!f || f.s || (f.home !== me && f.away !== me)) throw new GameError("Jogo não encontrado");
      c.matchPlan = { fixtureId: f.id, ...sanitizeTeamChoice(squadOf(WORLD, c, me), a.plan.tactics, a.plan.lineup) };
      return {};
    }
    case "prepareLive": {
      // Só para jogo contra a IA: a animação roda inteira no navegador, como no Amistoso.
      // Partida entre dois humanos usa o motor persistido em game/live.ts.
      const f = pendingTodayFixture(c, a.fixtureId, me);
      const side: Side = f.home === me ? "home" : "away";
      return { prepared: prepareMatch(WORLD, c, f, { manual: { [side]: true } }) };
    }
    case "recordDetailedResult": {
      const f = pendingTodayFixture(c, a.fixtureId, me);
      recordResult(WORLD, c, f, a.result);
      return { result: a.result };
    }
    default:
      throw new GameError("Ação desconhecida");
  }
}

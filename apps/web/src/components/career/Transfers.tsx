"use client";

import { useState } from "react";
import { WORLD } from "@seja/data";
import { playerValue } from "@seja/engine/career";
import { isTransferWindowOpen } from "@seja/engine/world/career";
import { squadOf } from "@seja/engine/world/clubs";
import { fmtDate } from "@seja/engine/world/dates";
import { auctionPrice, isCommitted, reservedBudget, type TransferAction } from "@seja/engine/world/transfers";
import type { TransferOffer, WorldCareer } from "@seja/engine/world/types";
import type { Player } from "@seja/engine";
import ConfirmDialog from "./ConfirmDialog";

export type TransferControls = { busy: boolean; act: (action: TransferAction | { type: "sell"; playerId: string }) => Promise<unknown> };

const money = (price: number) => `${price.toLocaleString("pt-BR", { minimumFractionDigits: 1 })} mi`;
const clubName = (id: string) => WORLD.clubs[id]?.name ?? id;

function TermsForm({ price, players, selected = [], busy, label, onSubmit }: {
  price: number;
  players: Player[];
  selected?: string[];
  busy: boolean;
  label: string;
  onSubmit: (price: number, ids: string[]) => Promise<unknown>;
}) {
  const [amount, setAmount] = useState(String(price));
  const [ids, setIds] = useState(selected);
  return (
    <form className="controls" onSubmit={(event) => {
      event.preventDefault();
      void onSubmit(Number(amount), ids);
    }}>
      <label>Valor (mi) <input type="number" min="0" max="1000000" step="0.1" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
      <label>
        Jogadores de troca (opcional)
        <select multiple size={Math.min(5, Math.max(2, players.length))} value={ids} onChange={(event) => setIds(Array.from(event.target.selectedOptions, (option) => option.value))}>
          {players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
        </select>
      </label>
      <button className="btn-primary" disabled={busy || (!Number(amount) && !ids.length)}>{label}</button>
    </form>
  );
}

export function PlayerTransferActions({ career, player, clubId, busy, act }: TransferControls & { career: WorldCareer; player: Player; clubId: string }) {
  const id = player.id;
  const own = clubId === career.userClubId;
  const listed = Boolean(career.listings?.[id]);
  const blocked = career.notForSale?.includes(id);
  const committed = isCommitted(career, id);
  const open = isTransferWindowOpen(career.date);
  const [listing, setListing] = useState(false);
  const [minimum, setMinimum] = useState("");
  const [proposing, setProposing] = useState(false);
  const [auction, setAuction] = useState(false);
  const exchangePool = () => squadOf(WORLD, career, career.userClubId).players.filter((p) => !career.notForSale?.includes(p.id) && !isCommitted(career, p.id));

  if (!own) {
    if (!(career.humanClubIds ?? []).includes(clubId)) return null;
    if (blocked || committed) return <span className="tag">Indisponível para negociação</span>;
    return proposing ? (
      <TermsForm busy={busy} label="Enviar proposta" price={playerValue(player)} players={exchangePool()} onSubmit={async (price, playersIn) => {
        if (await act({ type: "proposeTransfer", toClubId: clubId, playerId: id, price, playersIn })) setProposing(false);
      }} />
    ) : <button className="btn-secondary" disabled={busy} onClick={() => setProposing(true)}>Propor transferência</button>;
  }

  return (
    <>
      {listed && <span className="tag green">Listado · {career.transferOffers?.filter((offer) => offer.playerId === id && offer.origin === "listing" && offer.status === "pending").length ?? 0} proposta(s)</span>}
      {committed && <span className="tag gold">Transferência agendada</span>}
      {blocked && <span className="tag">Não vendável</span>}
      {!open && <span className="muted small">Leilão e lista só na janela aberta.</span>}
      <button className="btn-secondary small" disabled={busy || !open || blocked || committed} onClick={() => setAuction(true)}>Leiloar por {money(auctionPrice(player))}</button>
      {listed
        ? <button className="btn-secondary small" disabled={busy} onClick={() => void act({ type: "unlistPlayer", playerId: id })}>Tirar da lista</button>
        : <button className="btn-secondary small" disabled={busy || !open || blocked || committed} onClick={() => setListing(!listing)}>Listar para transferência</button>}
      <button className="btn-secondary small" disabled={busy} onClick={() => void act({ type: "setNotForSale", playerId: id, value: !blocked })}>
        {blocked ? "Voltar a receber propostas" : "Marcar como não vendável"}
      </button>
      {listing && !listed && !blocked && open && (
        <form className="controls" onSubmit={(event) => {
          event.preventDefault();
          void act({ type: "listPlayer", playerId: id, minPrice: minimum === "" ? undefined : Number(minimum) }).then((result) => {
            if (result) setListing(false);
          });
        }}>
          <label>Preço mínimo (mi, opcional) <input type="number" min="0" max="1000000" step="0.1" value={minimum} onChange={(event) => setMinimum(event.target.value)} /></label>
          <button className="btn-primary" disabled={busy}>Anunciar</button>
        </form>
      )}
      {auction && <ConfirmDialog message={`Leiloar ${player.name} por ${money(auctionPrice(player))}? A venda é imediata se houver comprador.`} confirmLabel="Leiloar" onCancel={() => setAuction(false)} onConfirm={() => {
        setAuction(false);
        void act({ type: "sell", playerId: id });
      }} />}
    </>
  );
}

const statusText: Record<TransferOffer["status"], string> = {
  pending: "Em aberto", scheduled: "Agendada", completed: "Concluída",
  rejected: "Recusada", expired: "Expirada", withdrawn: "Retirada", cancelled: "Cancelada",
};

export function TransferInbox({ career, act, busy }: TransferControls & { career: WorldCareer }) {
  const me = career.userClubId;
  const windowOpen = isTransferWindowOpen(career.date);
  const reserved = reservedBudget(career);
  const all = [...(career.transferOffers ?? [])].sort((a, b) => a.date === b.date ? b.id - a.id : b.date.localeCompare(a.date));
  const current = all.filter(({ status }) => status === "pending" || status === "scheduled");
  const past = all.filter(({ status }) => status !== "pending" && status !== "scheduled");
  const [counterId, setCounterId] = useState<number>();
  const renderOffer = (offer: TransferOffer) => {
    const { id, playerName, buyerClubId, sellerClubId, origin, status } = offer;
    const human = origin === "human";
    const myTurn = offer.turnClubId === me;
    const canRespond = status === "pending" && myTurn;
    const counterpart = buyerClubId === me ? sellerClubId : buyerClubId;
    const buyerPlayers = human ? squadOf(WORLD, career, buyerClubId).players : [];
    const exchange = offer.exchangeNames ?? [];
    const respond = (action: "accept" | "reject") => void act({ type: human ? "respondTransfer" : "respondOffer", offerId: id, action });
    return (
      <div key={id} className="card">
        <div className="card-title">
          <b>{playerName} · {clubName(counterpart)}</b>
          <span className={`tag ${canRespond ? "green" : ""}`}>{statusText[status]}</span>
        </div>
        <p className="small">
          {human ? `Negociação entre técnicos · Rodada ${offer.round}/3` : origin === "listing" ? "Lista de transferência" : "Proposta espontânea"}
          {" · "}{money(offer.price)}{exchange.length ? ` + ${exchange.join(", ")}` : ""}
        </p>
        {status === "pending" && <p className="muted small">{myTurn ? "Sua resposta" : `Aguardando ${clubName(offer.turnClubId)}`} até {fmtDate(offer.expiresDate, false)}.</p>}
        {status === "scheduled" && offer.scheduledDate && <p className="muted small">Transferência em {fmtDate(offer.scheduledDate, false)}.</p>}
        {offer.reason && <p className="muted small">{offer.reason}</p>}
        {canRespond && (
          <div className="controls">
            <button className="btn-primary small" disabled={busy} onClick={() => respond("accept")}>{windowOpen ? "Aceitar" : "Aceitar e agendar"}</button>
            <button className="btn-secondary small" disabled={busy} onClick={() => respond("reject")}>Recusar</button>
            {human && offer.round < 3 && <button className="btn-secondary small" disabled={busy} onClick={() => setCounterId(counterId === id ? undefined : id)}>Contrapropor</button>}
          </div>
        )}
        {canRespond && human && counterId === id && offer.round < 3 && (
          <TermsForm key={`${id}-${offer.round}`} busy={busy} label="Enviar contraproposta" price={offer.price} selected={offer.playersIn}
            players={buyerPlayers.filter((player) => !career.notForSale?.includes(player.id) && !isCommitted(career, player.id))}
            onSubmit={async (counterPrice, counterPlayersIn) => {
              if (await act({ type: "respondTransfer", offerId: id, action: "counter", counterPrice, counterPlayersIn })) setCounterId(undefined);
            }}
          />
        )}
        {status === "pending" && human && !myTurn && <button className="btn-secondary small" disabled={busy} onClick={() => void act({ type: "withdrawTransfer", offerId: id })}>Retirar proposta</button>}
      </div>
    );
  };
  return (
    <section className="card" aria-label="Propostas de transferência">
      <div className="card-title"><h3>Propostas e negociações</h3>{reserved > 0 && <span className="tag gold">Reservado: {money(reserved)}</span>}</div>
      {career.listingNotices?.[me] && <p className="muted small">{career.listingNotices[me]}</p>}
      {current.length ? current.map(renderOffer) : <p className="muted small">Nenhuma proposta em aberto ou agendada.</p>}
      {past.length > 0 && <details><summary>Histórico recente</summary>{past.slice(0, 20).map(renderOffer)}</details>}
    </section>
  );
}

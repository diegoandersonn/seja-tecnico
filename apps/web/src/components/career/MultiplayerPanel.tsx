"use client";

import { useEffect, useState } from "react";
import { WORLD } from "@seja/data";
import { careerApi } from "@/lib/career-api";
import Crest from "./Crest";

/** Resumo multiplayer exibido na sidebar: técnicos, clubes e prontidão. */
export default function MultiplayerPanel({ careerId, owner }: { careerId: string; owner: boolean }) {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof careerApi.multiplayer>> | null>(null);
  const [message, setMessage] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const load = () => careerApi.multiplayer(careerId).then(setInfo).catch(() => setMessage("Não foi possível carregar o multiplayer"));
  useEffect(() => {
    void load();
    const timer = window.setInterval(load, 10_000);
    return () => window.clearInterval(timer);
  }, [careerId]);
  const invite = async () => {
    try {
      const { token } = await careerApi.createInvite(careerId);
      const link = `${window.location.origin}/convites/${token}`;
      await navigator.clipboard?.writeText(link);
      setInviteLink(link);
      setMessage("Link copiado.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível gerar o convite");
    }
  };
  return (
    <section className="sidebar-multiplayer" aria-label="Multiplayer">
      <div className="sb-mp-head">
        <h3>👥 Multiplayer</h3>
        {owner && info && !info.lobby?.started && <button className="btn-secondary small" onClick={() => void invite()}>Convidar</button>}
      </div>
      {message && <p className="muted small sb-mp-msg">{message}</p>}
      {info ? (
        <>
          <div className="sb-mp-list">
            {info.members.map((member) => (
              <div className="sb-mp-row" key={member.userId} title={`${member.name} · ${WORLD.clubs[member.clubId]?.name ?? member.clubId}`}>
                <Crest id={member.clubId} size="xs" />
                <div className="sb-mp-info">
                  <b>{WORLD.clubs[member.clubId]?.name ?? member.clubId}</b>
                  <span>{member.name}</span>
                </div>
                <span className={`tag ${member.readyFixtureId ? "green" : ""}`}>{member.readyFixtureId ? "Pronto" : "Ajustando"}</span>
              </div>
            ))}
          </div>
          <p className="muted small sb-mp-msg">{info.availableClubs.length} clube(s) disponível(is)</p>
          {owner && inviteLink && (
            <div className="sb-mp-invite">
              <input readOnly value={inviteLink} aria-label="Link de convite" onFocus={(event) => event.currentTarget.select()} />
              <button className="btn-link small" onClick={() => void navigator.clipboard?.writeText(inviteLink)}>Copiar novamente</button>
            </div>
          )}
        </>
      ) : (
        <p className="muted small sb-mp-msg">Carregando técnicos…</p>
      )}
    </section>
  );
}

"use client";

import { useEffect, useState } from "react";
import { WORLD, leagueClubs } from "@seja/data";
import { careerApi } from "@/lib/career-api";
import Crest from "./Crest";

export default function MultiplayerLobby({ careerId, onStarted }: { careerId: string; onStarted: () => void }) {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof careerApi.multiplayer>> | null>(null);
  const [inviteSent, setInviteSent] = useState(false);
  const [clubId, setClubId] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const [message, setMessage] = useState("");
  const [startYear, setStartYear] = useState<number | null>(null);
  const load = () =>
    careerApi
      .multiplayer(careerId)
      .then((next) => {
        if (next.lobby?.started) {
          onStarted();
          return;
        }
        setInfo(next);
        setInviteSent(next.lobby?.inviteSent ?? false);
        setClubId((current) => current || next.availableClubs[0] || "");
      })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Não foi possível carregar o lobby"));
  useEffect(() => {
    void load();
    const timer = window.setInterval(load, 3_000);
    return () => window.clearInterval(timer);
  }, [careerId]);
  useEffect(() => {
    careerApi
      .get(careerId)
      .then((c) => setStartYear(c.state.startYear))
      .catch(() => undefined);
  }, [careerId]);
  const invite = async () => {
    try {
      const { token } = await careerApi.createInvite(careerId);
      const link = `${window.location.origin}/convites/${token}`;
      await navigator.clipboard?.writeText(link);
      setInviteLink(link);
      setInviteSent(true);
      setMessage("Convite gerado e copiado.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível gerar o convite");
    }
  };
  const start = async () => {
    try {
      await careerApi.startMultiplayer(careerId);
      onStarted();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível iniciar a carreira");
    }
  };
  const chooseClub = async () => {
    try {
      await careerApi.selectLobbyClub(careerId, clubId);
      setMessage("Clube selecionado.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível selecionar o clube");
    }
  };
  const removeMember = async (memberId: string) => {
    try {
      await careerApi.removeLobbyMember(careerId, memberId);
      setMessage("Participante removido do lobby.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível remover o participante");
    }
  };
  const mePending = info?.clubId.startsWith("__pending__");
  return (
    <div className="card start-hero">
      <span className="auth-kicker">LOBBY MULTIPLAYER</span>
      <h2>Monte sua carreira com amigos</h2>
      <p className="muted">Envie o convite antes de iniciar. Cada pessoa escolhe um clube livre e não poderá trocar depois.</p>
      <div className="card">
        <div className="card-title"><h3>Participantes e clubes escolhidos</h3><span className="tag">{info?.members.length ?? 0} técnico(s)</span></div>
        {info ? (
          <div className="table-wrap">
          <table className="data lobby-table">
            <thead><tr><th>Técnico</th><th>Clube selecionado</th><th>Papel</th><th /></tr></thead>
            <tbody>
              {info.members.map((member) => (
                <tr key={member.userId}>
                  <td><span className={`presence-dot${member.online ? " on" : ""}`} title={member.online ? "Online" : "Offline"} />{member.name}</td>
                  <td>
                    {member.clubId.startsWith("__pending__") ? (
                      <span className="muted">Aguardando escolha</span>
                    ) : <span className="club-cell"><Crest id={member.clubId} size="xs" />{WORLD.clubs[member.clubId]?.name ?? member.clubId}</span>}
                  </td>
                  <td>{member.role === "owner" ? "Administrador" : "Participante"}</td>
                  <td>{info.role === "owner" && member.role !== "owner" && <button className="btn-link small" onClick={() => confirm(`Remover ${member.name} do lobby?`) && void removeMember(member.userId)}>Remover</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        ) : <p className="muted">Carregando participantes…</p>}
      </div>
      {mePending && (
        <div className="card">
          <div className="card-title"><h3>Escolha seu clube</h3><span className="muted small">Clubes já escolhidos não aparecem aqui.</span></div>
          {(
            [
              ["brasileirao-a", "Série A"],
              ["brasileirao-b", "Série B"],
              ["brasileirao-c", "Série C"],
              ["premier-league", "Premier League"],
              ["laliga", "LaLiga"],
              ["liga-portugal", "Liga Portugal"],
            ] as const
          ).map(([compId, label]) => {
            const clubs = startYear ? leagueClubs(startYear, compId).filter((id) => info?.availableClubs.includes(id)) : [];
            if (!clubs.length) return null;
            return (
              <div key={compId}>
                <h5 style={{ margin: "14px 0 8px" }}>{label}</h5>
                <div className="club-grid">
                  {clubs.map((id) => {
                    const club = WORLD.clubs[id];
                    return (
                      <button
                        key={id}
                        className={`club-card ${clubId === id ? "active" : ""}`}
                        onClick={() => setClubId(id)}
                        style={{ borderTopColor: club?.colors.primary }}
                      >
                        <div className="club-top"><Crest id={id} size="small" /><b>{club?.name ?? id}</b></div>
                        <span className="muted small">{club?.state ?? club?.country}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <div className="controls">
            <button className="btn-primary" disabled={!clubId} onClick={() => void chooseClub()}>
              {clubId ? `Confirmar ${WORLD.clubs[clubId]?.name ?? clubId}` : "Escolha um clube"}
            </button>
          </div>
        </div>
      )}
      {info?.role === "owner" && <div className="controls">
        <button className="btn-secondary" onClick={() => void invite()}>🔗 Gerar convite</button>
        <button className="btn-primary" disabled={!inviteSent} onClick={() => void start()}>Iniciar carreira</button>
      </div>}
      {info?.role === "owner" && inviteLink && (
        <div className="card">
          <div className="card-title"><h3>Link de convite</h3><button className="btn-link small" onClick={() => void navigator.clipboard?.writeText(inviteLink)}>Copiar novamente</button></div>
          <input readOnly value={inviteLink} aria-label="Link de convite" onFocus={(event) => event.currentTarget.select()} />
        </div>
      )}
      {message && <p className="muted">{message}</p>}
      {info?.role === "owner" && !inviteSent && <p className="muted small">Para iniciar, gere e envie ao menos um convite.</p>}
      {info?.role !== "owner" && <p className="muted small">Aguardando o administrador iniciar a carreira.</p>}
    </div>
  );
}

"use client";

import { useState } from "react";
import { POSITION_LABEL } from "@seja/engine";
import { fmtDate } from "@seja/engine/world/dates";
import type { WorldCareer } from "@seja/engine/world/types";
import CompetitionLogo from "./CompetitionLogo";
import Crest from "./Crest";

interface Props {
  career: WorldCareer;
}

export default function CareerHistory({ career }: Props) {
  const [year, setYear] = useState(career.history[0]?.year);
  const season = career.history.find((item) => item.year === year);
  const fixtures = (career.archive ?? []).filter((fixture) => fixture.year === year).sort((a, b) => b.date.localeCompare(a.date));
  const record = fixtures.reduce(
    (total, fixture) => {
      const scored = fixture.home === career.userClubId ? fixture.s!.h : fixture.s!.a;
      const conceded = fixture.home === career.userClubId ? fixture.s!.a : fixture.s!.h;
      total.played += 1;
      total.goalsFor += scored;
      total.goalsAgainst += conceded;
      if (scored > conceded) total.wins += 1;
      else if (scored === conceded) total.draws += 1;
      else total.losses += 1;
      return total;
    },
    { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 },
  );

  if (!career.history.length || !season) {
    return <div className="card"><h3>Histórico de temporadas</h3><p className="muted">A primeira temporada ainda não foi encerrada.</p></div>;
  }

  return (
    <div className="history-view">
      <div className="card">
        <div className="setup-head">
          <div>
            <h3>Histórico de temporadas</h3>
            <p className="muted small">Campanhas, competições, elenco e números individuais.</p>
          </div>
          <select aria-label="Selecionar temporada" value={year} onChange={(event) => setYear(Number(event.target.value))}>
            {career.history.map((item) => <option key={item.year} value={item.year}>Temporada {item.year}</option>)}
          </select>
        </div>

        <div className="career-summary history-summary">
          <div><span>Jogos</span><b>{record.played}</b></div>
          <div><span>Campanha</span><b>{record.played ? `${record.wins}V · ${record.draws}E · ${record.losses}D` : "—"}</b></div>
          <div><span>Gols</span><b>{record.played ? `${record.goalsFor}–${record.goalsAgainst}` : "—"}</b></div>
          <div><span>Brasileirão</span><b>{season.leaguePos ? `${season.leaguePos}º lugar` : "—"}</b></div>
        </div>

        <h4>Títulos</h4>
        {season.titles.length ? <div className="history-titles">{season.titles.map((title) => <span key={title}>🏆 {title}</span>)}</div> : <p className="muted small">Nenhum título nesta temporada.</p>}
      </div>

      <div className="card">
        <h3>Competições disputadas</h3>
        {season.competitions?.length ? (
          <table className="data">
            <thead><tr><th>Competição</th><th>Campanha</th></tr></thead>
            <tbody>{season.competitions.map((competition) => (
              <tr key={competition.id}>
                <td><span className="club-cell"><CompetitionLogo id={competition.id} name={competition.name} size="xs" />{competition.name}</span></td>
                <td>{competition.campaign}</td>
              </tr>
            ))}</tbody>
          </table>
        ) : <p className="muted">Detalhes de competições não foram registrados nesta carreira antiga.</p>}
      </div>

      <div className="card">
        <h3>Elenco e números</h3>
        {season.squad?.length ? (
          <div className="history-table-wrap">
            <table className="data">
              <thead><tr><th>Jogador</th><th>Pos.</th><th>OVR</th><th>J</th><th>G</th><th>A</th><th>Nota</th></tr></thead>
              <tbody>{[...season.squad].sort((a, b) => b.appearances - a.appearances || b.goals - a.goals || a.name.localeCompare(b.name)).map((player) => (
                <tr key={player.id}>
                  <td><b>{player.number}</b> {player.name}</td>
                  <td>{POSITION_LABEL[player.position]}</td>
                  <td>{player.overall}</td>
                  <td>{player.appearances}</td>
                  <td>{player.goals}</td>
                  <td>{player.assists}</td>
                  <td>{player.appearances ? player.rating.toFixed(2) : "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="muted">O elenco é registrado ao encerrar as novas temporadas.</p>}
      </div>

      <div className="card">
        <h3>Partidas da temporada</h3>
        {fixtures.length ? (
          <div className="history-fixtures">
            {fixtures.map((fixture) => (
              <div key={fixture.id} className="history-fixture">
                <span className="muted small">{fmtDate(fixture.date, false)} · {fixture.compName}</span>
                <span><Crest id={fixture.home} size="xs" /> {fixture.home} <b>{fixture.s!.h}–{fixture.s!.a}</b> {fixture.away} <Crest id={fixture.away} size="xs" /></span>
              </div>
            ))}
          </div>
        ) : <p className="muted">Não há partidas arquivadas para esta temporada.</p>}
      </div>
    </div>
  );
}

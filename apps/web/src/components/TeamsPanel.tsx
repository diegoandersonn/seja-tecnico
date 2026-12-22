"use client";

import { useState } from "react";
import { POSITION_LABEL, overallAt, type MatchSetup, type Player, type Position, type TeamData } from "@seja/engine";
import { parseTeam } from "@/data/teams";
import { ovrClass } from "./format";
import { PlayerFilterBar, SortTh, usePlayerFilter } from "./PlayerFilter";

const NO_PLAYERS: Player[] = [];
const identity = (p: Player) => p;

interface Props {
  setups: MatchSetup[];
  onImport: (teams: TeamData[]) => void;
  onRemove: (id: string) => void;
  onReset: () => void;
  onUpdateTeam: (team: TeamData) => void;
}

const ATTRS = ["pace", "shooting", "passing", "dribbling", "defending", "physical", "goalkeeping", "stamina"] as const;
const ATTR_LABEL: Record<(typeof ATTRS)[number], string> = {
  pace: "VEL",
  shooting: "FIN",
  passing: "PAS",
  dribbling: "DRI",
  defending: "DEF",
  physical: "FIS",
  goalkeeping: "GOL",
  stamina: "RES",
};
const POSITIONS = Object.keys(POSITION_LABEL) as Position[];
const SQUAD: Position[] = ["GK", "RB", "CB", "CB", "LB", "CDM", "CM", "CM", "RM", "LM", "ST", "ST", "GK", "CB", "LB", "CM", "CAM", "RW"];

const clamp = (v: number) => Math.max(1, Math.min(99, Math.round(v) || 1));
const rnd = () => 60 + Math.floor(Math.random() * 11);

function newPlayer(id: string, number: number, position: Position, attr: () => number): Player {
  return {
    id,
    name: `Jogador ${number}`,
    number,
    position,
    age: 25,
    attributes: {
      pace: attr(), shooting: attr(), passing: attr(), dribbling: attr(),
      defending: attr(), physical: attr(), goalkeeping: position === "GK" ? attr() : 20, stamina: attr(),
    },
  };
}

export default function TeamsPanel({ setups, onImport, onRemove, onReset, onUpdateTeam }: Props) {
  const [selected, setSelected] = useState(setups[0]?.team.id);
  const [error, setError] = useState("");
  const current = setups.find((s) => s.team.id === selected) ?? setups[0];

  const importFiles = async (files: FileList | null) => {
    if (!files) return;
    try {
      const teams = await Promise.all([...files].map(async (f) => parseTeam(JSON.parse(await f.text()))));
      onImport(teams);
      setError("");
      setSelected(teams[0]?.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const exportTeam = () => {
    if (!current) return;
    const data: TeamData = { ...current.team, tactics: current.tactics, lineup: current.lineup };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${current.team.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const team = current?.team;
  // sem ordenação automática por overall enquanto edita: ordem do elenco, a não ser que o usuário clique num cabeçalho
  const { filter, setFilter, list: shownPlayers, sortBy } = usePlayerFilter(team?.players ?? NO_PLAYERS, identity, undefined, { sort: "number", dir: "asc" });
  const update = (patch: Partial<TeamData>) => team && onUpdateTeam({ ...team, ...patch });
  const updatePlayer = (id: string, patch: Partial<Player>) =>
    team && update({ players: team.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) });

  const addPlayer = () => {
    if (!team) return;
    const number = Math.max(0, ...team.players.map((p) => p.number)) + 1;
    update({ players: [...team.players, newPlayer(`${team.id}-${Date.now()}`, number, "CM", () => 60)] });
  };

  const removePlayer = (id: string) => {
    if (!team) return;
    const rest = team.players.filter((p) => p.id !== id);
    if (rest.length < 11) return setError("O elenco precisa de pelo menos 11 jogadores.");
    if (!rest.some((p) => p.position === "GK")) return setError("O elenco precisa de pelo menos um goleiro.");
    setError("");
    update({ players: rest });
  };

  const createTeam = () => {
    const id = `time-${Date.now()}`;
    const players = SQUAD.map((pos, i) => newPlayer(`${id}-${i + 1}`, i + 1, pos, rnd));
    const base = current?.tactics ?? setups[0]?.tactics;
    const t: TeamData = {
      id,
      name: "Novo Time",
      shortName: "NOV",
      colors: { primary: "#2563eb", secondary: "#ffffff" },
      tactics: base ? { ...base, formation: "4-4-2" } : {
        formation: "4-4-2", mentality: 0, pressing: 3, tempo: 3, width: "normal", passingStyle: "mixed", defensiveLine: "medium",
      },
      lineup: players.slice(0, 11).map((p) => p.id),
      players,
    };
    onImport([t]);
    setSelected(id);
  };

  const duplicateTeam = () => {
    if (!current) return;
    const id = `${current.team.id}-copia-${Date.now()}`;
    const map = new Map(current.team.players.map((p, i) => [p.id, `${id}-${i + 1}`]));
    const t: TeamData = {
      ...current.team,
      id,
      name: `${current.team.name} (cópia)`,
      tactics: { ...current.tactics },
      lineup: current.lineup.map((pid) => map.get(pid) ?? pid),
      players: current.team.players.map((p) => ({ ...p, id: map.get(p.id)!, attributes: { ...p.attributes } })),
    };
    onImport([t]);
    setSelected(id);
  };

  return (
    <div>
      <div className="card controls">
        <label className="btn-secondary file">
          Importar JSON
          <input type="file" accept="application/json" multiple hidden onChange={(e) => importFiles(e.target.files)} />
        </label>
        <button className="btn-secondary" onClick={exportTeam}>Exportar time selecionado</button>
        <button className="btn-secondary" onClick={createTeam}>Criar time novo</button>
        <button className="btn-secondary" onClick={duplicateTeam}>Duplicar time</button>
        <button className="btn-secondary" onClick={onReset}>Desfazer edições</button>
        {error && <span className="error">{error}</span>}
      </div>

      <div className="chips">
        {setups.map((s) => (
          <button key={s.team.id} className={`chip ${s.team.id === current?.team.id ? "active" : ""}`} onClick={() => setSelected(s.team.id)}>
            <span className="dot" style={{ background: s.team.colors.primary }} /> {s.team.name}
          </button>
        ))}
      </div>

      {current && team && (
        <div className="card">
          <div className="setup-head">
            <div className="editor-head">
              <label>Nome<input value={team.name} onChange={(e) => update({ name: e.target.value })} /></label>
              <label>Sigla<input className="editor-short" maxLength={4} value={team.shortName} onChange={(e) => update({ shortName: e.target.value.toUpperCase() })} /></label>
              <label>Primária<input type="color" value={team.colors.primary} onChange={(e) => update({ colors: { ...team.colors, primary: e.target.value } })} /></label>
              <label>Secundária<input type="color" value={team.colors.secondary} onChange={(e) => update({ colors: { ...team.colors, secondary: e.target.value } })} /></label>
            </div>
            <button className="btn-link" onClick={() => onRemove(team.id)}>remover time</button>
          </div>
          <PlayerFilterBar f={filter} set={setFilter} total={team.players.length} shown={shownPlayers.length} />
          <div className="editor-scroll">
            <table className="data editor-table">
              <thead>
                <tr>
                  <SortTh label="Nº" k="number" f={filter} sortBy={sortBy} />
                  <SortTh label="Jogador" k="name" f={filter} sortBy={sortBy} />
                  <th>Foto (URL)</th>
                  <SortTh label="Pos" k="position" f={filter} sortBy={sortBy} />
                  <SortTh label="Idade" k="age" f={filter} sortBy={sortBy} />
                  <SortTh label="OVR" k="overall" f={filter} sortBy={sortBy} />
                  {ATTRS.map((a) => <th key={a}>{ATTR_LABEL[a]}</th>)}
                  <th>Situação</th><th></th>
                </tr>
              </thead>
              <tbody>
                {shownPlayers.map((p) => (
                  <tr key={p.id}>
                    <td><input type="number" className="editor-num" min={1} max={99} value={p.number} onChange={(e) => updatePlayer(p.id, { number: clamp(+e.target.value) })} /></td>
                    <td>
                      <div className="editor-name">
                        {p.photo && <img className="editor-photo" src={p.photo} alt="" />}
                        <input value={p.name} onChange={(e) => updatePlayer(p.id, { name: e.target.value })} />
                      </div>
                    </td>
                    <td><input className="editor-url" placeholder="https://…" value={p.photo ?? ""} onChange={(e) => updatePlayer(p.id, { photo: e.target.value || undefined })} /></td>
                    <td>
                      <select value={p.position} onChange={(e) => updatePlayer(p.id, { position: e.target.value as Position })}>
                        {POSITIONS.map((pos) => <option key={pos} value={pos}>{POSITION_LABEL[pos]}</option>)}
                      </select>
                    </td>
                    <td><input type="number" className="editor-num" min={14} max={50} value={p.age ?? ""} onChange={(e) => updatePlayer(p.id, { age: e.target.value ? Math.round(+e.target.value) : undefined })} /></td>
                    <td><span className={ovrClass(overallAt(p))}>{overallAt(p)}</span></td>
                    {ATTRS.map((a) => (
                      <td key={a} className={`attr attr-${Math.floor(p.attributes[a] / 10)}`}>
                        <input type="number" className="editor-num" min={1} max={99} value={p.attributes[a]}
                          onChange={(e) => updatePlayer(p.id, { attributes: { ...p.attributes, [a]: clamp(+e.target.value) } })} />
                      </td>
                    ))}
                    <td>{current.lineup.includes(p.id) ? "Titular" : <span className="muted">Reserva</span>}</td>
                    <td><button className="btn-link" title="Remover jogador" onClick={() => removePlayer(p.id)}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="btn-secondary editor-add" onClick={addPlayer}>+ Adicionar jogador</button>
        </div>
      )}
    </div>
  );
}

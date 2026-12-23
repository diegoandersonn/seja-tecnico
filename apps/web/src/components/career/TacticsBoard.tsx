"use client";

import { useEffect, useRef, useState } from "react";
import {
  FORMATIONS,
  MENTALITY_LABEL,
  POSITION_LABEL,
  ROLE_INFO,
  autoLineup,
  familiarity,
  overall,
  overallAt,
  rolesFor,
  simulateMatch,
  type GamePlan,
  type Mentality,
  type Player,
  type Role,
  type Tactics,
  type TeamData,
} from "@seja/engine";
import { unavailable } from "@seja/engine/season";
import { squadOf } from "@seja/engine/world/clubs";
import { STYLE_NAME, avgStrength, nextUserFixture, prepareMatch } from "@seja/engine/world/career";
import type { WorldCareer } from "@seja/engine/world/types";
import { WORLD } from "@seja/data";
import { formationBases } from "../pitchSim";
import { ovrClass } from "../format";
import Crest from "./Crest";
import PlayerDetail from "./PlayerDetail";
import { adviseTactics, adviseVsOpponent, strengthOf, type Advice } from "./tacticsAdvisor";
import type { CareerAction } from "@/lib/career-api";

interface Props {
  career: WorldCareer;
  onAction: (action: CareerAction) => Promise<unknown>;
}

type Panel = "style" | "instructions" | "roles" | "setpieces" | "plan" | "opponent" | "history";

const STYLES: { id: NonNullable<Tactics["style"]>; icon: string; desc: string; patch: Partial<Tactics> }[] = [
  { id: "balanced", icon: "⚖️", desc: "Sem bônus nem custos: bom ponto de partida.", patch: { style: "balanced" } },
  { id: "tiki-taka", icon: "🎯", desc: "Posse e toque curto: +posse, +acerto de passe, menos chutes de longe. Pede meio-campo técnico.", patch: { style: "tiki-taka", passingStyle: "short", tempo: 3, pressing: 4 } },
  { id: "counter", icon: "⚡", desc: "Defende baixo e sai rápido: muitos contra-ataques, pouca posse. Pede atacantes velozes.", patch: { style: "counter", passingStyle: "direct", defensiveLine: "low", tempo: 4, mentality: -1 } },
  { id: "gegenpress", icon: "🔥", desc: "Pressão sufocante e linha alta: rouba a bola no ataque, mas cansa 10% mais e expõe as costas.", patch: { style: "gegenpress", pressing: 5, defensiveLine: "high", tempo: 4 } },
  { id: "long-ball", icon: "🚀", desc: "Lançamentos e jogo aéreo: +cruzamentos e cabeceios. Pede um centroavante forte pelo alto.", patch: { style: "long-ball", passingStyle: "direct", width: "wide" } },
];

type Option<T> = { value: T; label: string; desc: string };
const INSTRUCTIONS: { key: keyof Tactics; title: string; options: Option<string | number | boolean>[] }[] = [
  {
    key: "mentality",
    title: "Mentalidade",
    options: [
      { value: -2, label: "Retranca", desc: "Só defende: sofre pouco, cria quase nada" },
      { value: -1, label: "Defensiva", desc: "Prioriza a defesa; ataca com poucos" },
      { value: 0, label: "Equilibrada", desc: "Ataca e defende na mesma medida" },
      { value: 1, label: "Ofensiva", desc: "Mais gente no ataque; mais espaço atrás" },
      { value: 2, label: "Tudo ou nada", desc: "Pressão total pelo gol; defesa exposta" },
    ],
  },
  {
    key: "pressing",
    title: "Pressão",
    options: [1, 2, 3, 4, 5].map((v) => ({
      value: v,
      label: ["Muito baixa", "Baixa", "Média", "Alta", "Sufocante"][v - 1],
      desc: v >= 4 ? "Mais posse e roubadas · cansa mais, mais faltas e cartões" : v <= 2 ? "Poupa energia · cede a bola ao rival" : "Equilíbrio entre energia e posse",
    })),
  },
  {
    key: "tempo",
    title: "Ritmo",
    options: [1, 2, 3, 4, 5].map((v) => ({
      value: v,
      label: ["Muito lento", "Lento", "Normal", "Rápido", "Frenético"][v - 1],
      desc: v >= 4 ? "Mais lances por minuto · mais erros e cansaço" : v <= 2 ? "Cadencia o jogo · menos chances para os dois" : "Ritmo padrão",
    })),
  },
  {
    key: "width",
    title: "Amplitude",
    options: [
      { value: "narrow", label: "Fechada", desc: "Joga por dentro: dribles e tabelas; poucos cruzamentos" },
      { value: "normal", label: "Normal", desc: "Mistura jogo por dentro e pelos lados" },
      { value: "wide", label: "Aberta", desc: "Abre o campo: muitos cruzamentos" },
    ],
  },
  {
    key: "passingStyle",
    title: "Passe",
    options: [
      { value: "short", label: "Curto", desc: "+posse e acerto · ataques mais lentos" },
      { value: "mixed", label: "Misto", desc: "Equilíbrio" },
      { value: "direct", label: "Direto", desc: "Chega rápido ao ataque · perde mais a bola; bom contra linha alta" },
    ],
  },
  {
    key: "defensiveLine",
    title: "Linha defensiva",
    options: [
      { value: "low", label: "Baixa", desc: "Protege a área; cede o meio-campo e chutes de fora" },
      { value: "medium", label: "Média", desc: "Equilíbrio" },
      { value: "high", label: "Alta", desc: "Compacta o meio · expõe as costas a atacantes rápidos" },
    ],
  },
  {
    key: "marking",
    title: "Marcação",
    options: [
      { value: "zonal", label: "Por zona", desc: "Melhor no jogo aéreo e bola parada" },
      { value: "man", label: "Individual", desc: "Segura os dribladores · mais faltas" },
    ],
  },
  {
    key: "offsideTrap",
    title: "Linha de impedimento",
    options: [
      { value: false, label: "Não", desc: "Acompanha o atacante" },
      { value: true, label: "Sim", desc: "Mais impedimentos; quando falha, o atacante sai na cara do gol" },
    ],
  },
];

const MENT: Mentality[] = [-2, -1, 0, 1, 2];

export default function TacticsBoard({ career, onAction }: Props) {
  const team = squadOf(WORLD, career, career.userClubId);
  const tactics = team.tactics;
  const lineup = team.lineup;
  const status = career.status[career.userClubId];
  const out = unavailable(status);
  const byId = new Map(team.players.map((p) => [p.id, p]));
  const slots = FORMATIONS[tactics.formation];
  const bases = formationBases(tactics.formation);
  const [panel, setPanel] = useState<Panel>("style");
  const [selSlot, setSelSlot] = useState<number | null>(null);
  const [detail, setDetail] = useState<Player | null>(null);
  const dragId = useRef<string | null>(null);

  // relacionados: os definidos (sem titulares) ou, se vazio, os melhores reservas disponíveis
  const reserves = team.players.filter((p) => !lineup.includes(p.id));
  const benchIds = (tactics.bench ?? []).filter((id) => byId.has(id) && !lineup.includes(id));
  const bench = benchIds.map((id) => byId.get(id)!);
  const others = reserves.filter((p) => !benchIds.includes(p.id)).sort((a, b) => overall(b) - overall(a));

  const cond = (p: Player) => Math.round(status?.condition[p.id] ?? 100);
  const strength = strengthOf(team, tactics, lineup, status?.condition);
  const [baseStrength] = useState(strength);
  const advice = adviseTactics(team, tactics, lineup, status, out);
  const chem = career.chem?.[career.userClubId] ?? 72;

  // ---------- edição ----------

  const save = (patch: { tactics?: Partial<Tactics>; lineup?: string[]; setPieces?: TeamData["setPieces"] }) => {
    const nextTactics = { ...team.tactics, ...patch.tactics };
    const nextLineup = patch.lineup ?? team.lineup;
    nextTactics.bench = (nextTactics.bench ?? []).filter((id) => !nextLineup.includes(id));
    void onAction({ type: "setTeam", tactics: nextTactics, lineup: nextLineup, setPieces: patch.setPieces });
  };

  /** Coloca o jogador na vaga (trocando com quem estiver lá, seja titular ou reserva). */
  const place = (playerId: string, slotIdx: number) => {
    const next = [...lineup];
    const current = next[slotIdx];
    const from = next.indexOf(playerId);
    let benchNext = [...benchIds];
    if (from >= 0) next[from] = current;
    else {
      const bi = benchNext.indexOf(playerId);
      if (bi >= 0) benchNext[bi] = current;
      else benchNext = [...benchNext, current].slice(0, 12);
    }
    next[slotIdx] = playerId;
    save({ lineup: next, tactics: { bench: benchNext.filter((id) => id !== playerId) } });
    setSelSlot(null);
  };

  const toBench = (playerId: string, beforeId?: string) => {
    if (lineup.includes(playerId)) return;
    const list = benchIds.filter((id) => id !== playerId);
    const at = beforeId ? list.indexOf(beforeId) : -1;
    if (at >= 0) list.splice(at, 0, playerId);
    else list.push(playerId);
    save({ tactics: { bench: list.slice(0, 12) } });
  };

  const removeFromBench = (playerId: string) => save({ tactics: { bench: benchIds.filter((id) => id !== playerId) } });

  const setFormation = (formation: string) => {
    const nl = autoLineup(team, formation, [...out]);
    save({ tactics: { formation, roles: {} }, lineup: nl });
  };

  const quick = (mode: "best" | "rest" | "reserve" | "bench") => {
    const exclude = [...out];
    if (mode === "rest") exclude.push(...team.players.filter((p) => cond(p) < 82).map((p) => p.id));
    if (mode === "reserve") exclude.push(...lineup);
    if (mode === "bench") {
      const avail = reserves.filter((p) => !out.has(p.id)).sort((a, b) => overall(b) - overall(a));
      const gk = avail.find((p) => p.position === "GK");
      const pick = [...(gk ? [gk] : []), ...avail.filter((p) => p !== gk)].slice(0, 11).map((p) => p.id);
      save({ tactics: { bench: pick } });
      return;
    }
    const nl = autoLineup(team, tactics.formation, exclude);
    // se faltou gente (ex.: time reserva curto), completa com os disponíveis
    save({ lineup: nl.some((x) => !x) ? autoLineup(team, tactics.formation, [...out]) : nl });
  };

  // ---------- planos salvos ----------
  const sets = career.tacticSets ?? [{ name: "Plano A", tactics, lineup }];
  const active = career.activeSet ?? 0;
  const saveSets = (next: typeof sets, activeSet: number, apply = false) =>
    void onAction({ type: "setTacticSets", sets: next, activeSet, apply });
  const switchSet = (i: number) => {
    const s = sets[i];
    if (!s) return;
    const ok = s.lineup.every((id) => team.players.some((p) => p.id === id));
    const next = sets.map((x) => ({ ...x, tactics: { ...x.tactics }, lineup: [...x.lineup] }));
    if (!ok) next[i].lineup = autoLineup(team, s.tactics.formation);
    saveSets(next, i, true);
  };
  const newSet = () => {
    if (sets.length >= 5) return;
    saveSets([...sets, { name: `Plano ${String.fromCharCode(65 + sets.length)}`, tactics, lineup }], sets.length);
  };
  const renameSet = () => {
    const name = prompt("Nome do plano:", sets[active]?.name);
    if (name) saveSets(sets.map((s, i) => (i === active ? { ...s, name: name.slice(0, 24) } : s)), active);
  };
  const deleteSet = () =>
    sets.length > 1 && confirm(`Apagar o ${sets[active].name}?`) && saveSets(sets.filter((_, i) => i !== active), 0, true);

  // ---------- render ----------

  const card = (p: Player, slotIdx?: number) => {
    const pos = slotIdx !== undefined ? slots[slotIdx] : p.position;
    const fam = familiarity(p.position, pos);
    const ovr = overallAt(p, pos);
    const famClass = fam >= 1 ? "fit-ok" : fam >= 0.9 ? "fit-mid" : "fit-bad";
    const c = cond(p);
    const form = career.form?.[p.id] ?? 0;
    const growth = overall(p) - (career.ovrBase?.[p.id] ?? overall(p));
    return (
      <div
        className={`tb-card ${famClass} ${out.has(p.id) ? "tb-out" : ""} ${selSlot === slotIdx && slotIdx !== undefined ? "tb-sel" : ""}`}
        draggable
        onDragStart={() => (dragId.current = p.id)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setDetail(p);
        }}
        title={`Duplo clique: ficha · ${p.name} · ${POSITION_LABEL[p.position]} · OVR ${overall(p)}${pos !== p.position ? ` (${ovr} como ${POSITION_LABEL[pos]})` : ""} · condição ${c}%`}
      >
        <div className="tb-shirt" style={{ background: WORLD.clubs[career.userClubId]?.colors.primary, color: WORLD.clubs[career.userClubId]?.colors.secondary }}>
          {p.number}
          {tactics.captain === p.id && <span className="tb-cap">C</span>}
        </div>
        <div className="tb-name">{p.name.split(" ").slice(-1)[0]}</div>
        <div className="tb-meta">
          {/* no banco não há lugar no campo dizendo a posição: mostra no cartão */}
           {slotIdx === undefined && <span className="tb-pos">{POSITION_LABEL[p.position]}</span>}
           <span className={ovrClass(ovr)}>{ovr}</span>
           {growth !== 0 && <span className={`season-delta ${growth > 0 ? "up" : "down"}`}>{growth > 0 ? `+${growth}` : growth}</span>}
           {out.has(p.id) ? <span>🚑</span> : form >= 0.5 ? <span style={{ color: "#34d399" }}>▲</span> : form <= -0.5 ? <span style={{ color: "#f87171" }}>▼</span> : null}
        </div>
        <div className="tb-cond"><div style={{ width: `${c}%`, background: c > 80 ? "#34d399" : c > 65 ? "#facc15" : "#f87171" }} /></div>
      </div>
    );
  };

  const candidates =
    selSlot !== null
      ? team.players
          .filter((p) => p.id !== lineup[selSlot])
          .sort((a, b) => Number(out.has(a.id)) - Number(out.has(b.id)) || Number(b.position === slots[selSlot]) - Number(a.position === slots[selSlot]) || overallAt(b, slots[selSlot]) - overallAt(a, slots[selSlot]))
      : [];

  /** Primeiro toque escolhe a vaga; tocar em outra troca os dois de lugar. */
  const tapSlot = (i: number) => {
    if (selSlot === null || selSlot === i) return setSelSlot(selSlot === i ? null : i);
    const moving = lineup[selSlot];
    if (moving) place(moving, i);
    else setSelSlot(i);
  };

  return (
    <div className="tb">
      {/* planos e ações rápidas */}
      <div className="card tb-top">
        <div className="tb-sets">
          {sets.map((s, i) => (
            <button key={i} className={`chip ${i === active ? "active" : ""}`} onClick={() => switchSet(i)}>{s.name}</button>
          ))}
          <button className="chip" onClick={newSet} title="Duplicar a tática atual num novo plano">＋ novo plano</button>
          <button className="btn-link small" onClick={renameSet}>renomear</button>
          {sets.length > 1 && <button className="btn-link small" onClick={deleteSet}>apagar</button>}
        </div>
        <div className="controls">
          <select value={tactics.formation} onChange={(e) => setFormation(e.target.value)} title="Formação">
            {Object.keys(FORMATIONS).map((f) => <option key={f}>{f}</option>)}
          </select>
          <button className="btn-secondary" onClick={() => quick("best")}>⭐ Melhor 11</button>
          <button className="btn-secondary" onClick={() => quick("rest")} title="Tira quem está com menos de 82% de condição">😮‍💨 Poupar cansados</button>
          <button className="btn-secondary" onClick={() => quick("reserve")} title="Escala quem não é titular">🔄 Time reserva</button>
          <button className="btn-secondary" onClick={() => quick("bench")}>🪑 Relacionar melhores</button>
        </div>
      </div>

      <div className="tb-grid">
        {/* campo */}
        <div>
          <div className="card tb-pitch-card">
            <div className="tb-pitch">
              <div className="tb-lines" />
              {slots.map((pos, i) => {
                const b = bases[i];
                const p = byId.get(lineup[i]);
                return (
                  <div
                    key={i}
                    className="tb-slot"
                    style={{ left: `${(b.y / 68) * 100}%`, top: `${Math.max(9, Math.min(91, 100 - Math.min(92, (b.x / 76) * 100) - 4))}%` }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => dragId.current && place(dragId.current, i)}
                    onClick={() => tapSlot(i)}
                  >
                    <span className="tb-pos">
                      {POSITION_LABEL[pos]}
                      {tactics.roles?.[i] ? ` · ${ROLE_INFO[tactics.roles[i]].label}` : ""}
                    </span>
                    {p ? card(p, i) : <div className="tb-card tb-empty">vazio</div>}
                  </div>
                );
              })}
            </div>
            <p className="muted small" style={{ margin: "8px 0 0" }}>
              Toque numa vaga para ver os jogadores da posição; toque em outra vaga para trocar os dois de lugar. Cores: verde = posição de origem · amarelo = parecida · vermelho = improvisado.
            </p>
          </div>

          {selSlot !== null && (
            <div className="card">
              <div className="card-title">
                <h3>Vaga: {POSITION_LABEL[slots[selSlot]]}</h3>
                <button className="btn-link" onClick={() => setSelSlot(null)}>fechar</button>
              </div>
              {rolesFor(slots[selSlot]).length > 0 && (
                <div className="chips">
                  <span className="muted small">Função:</span>
                  <button className={`chip ${!tactics.roles?.[selSlot] ? "active" : ""}`} onClick={() => save({ tactics: { roles: { ...tactics.roles, [selSlot]: undefined as unknown as Role } } })}>Padrão</button>
                  {rolesFor(slots[selSlot]).map((r) => (
                    <button key={r} className={`chip ${tactics.roles?.[selSlot] === r ? "active" : ""}`} title={ROLE_INFO[r].desc} onClick={() => save({ tactics: { roles: { ...tactics.roles, [selSlot]: r } } })}>
                      {ROLE_INFO[r].label}
                    </button>
                  ))}
                </div>
              )}
              <div className="tb-cands">
                {candidates.slice(0, 14).map((p) => (
                  <button key={p.id} className={`tb-cand ${out.has(p.id) ? "tb-out" : ""}`} onClick={() => place(p.id, selSlot)}>
                    <span className={ovrClass(overallAt(p, slots[selSlot]))}>{overallAt(p, slots[selSlot])}</span>
                    <span className="tb-cand-name">{p.name}</span>
                    <span className="muted small">{POSITION_LABEL[p.position]} · {p.age}a · {cond(p)}%</span>
                    <span className="muted small">{lineup.includes(p.id) ? "titular" : benchIds.includes(p.id) ? "banco" : ""}{out.has(p.id) ? " · indisponível" : ""}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="card">
            <div className="card-title">
              <h3>Banco de relacionados ({bench.length}/12)</h3>
              <span className="muted small">A ordem define quem entra primeiro</span>
            </div>
            <div className="tb-bench" onDragOver={(e) => e.preventDefault()} onDrop={() => dragId.current && toBench(dragId.current)}>
              {bench.map((p, i) => (
                <div key={p.id} className="tb-bench-item" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.stopPropagation(); if (dragId.current) toBench(dragId.current, p.id); }}>
                  <span className="tb-order">{i + 1}</span>
                  {card(p)}
                  <button className="btn-link small" onClick={() => removeFromBench(p.id)} title="Tirar dos relacionados">✕</button>
                </div>
              ))}
              {!bench.length && <p className="muted small">Arraste reservas para cá (ou use “Relacionar melhores”). Sem relacionados, todo o elenco fica disponível.</p>}
            </div>
            <h4 style={{ marginTop: 14 }}>Não relacionados</h4>
            <div className="tb-others">
              {others.map((p) => (
                <button key={p.id} className={`tb-other ${out.has(p.id) ? "tb-out" : ""}`} draggable onDragStart={() => (dragId.current = p.id)} onClick={() => toBench(p.id)} title="Clique para relacionar">
                  <span className={ovrClass(overall(p))}>{overall(p)}</span> {p.name} <span className="muted small">{POSITION_LABEL[p.position]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* painéis */}
        <div>
          <div className="card">
            <div className="card-title">
              <h3>Força do time</h3>
              <span className="muted small" title="Cresce quando a base titular se repete; cai com muitas mudanças">Entrosamento <b>{Math.round(chem)}</b>/95</span>
            </div>
            {(["goalkeeping", "defense", "midfield", "attack"] as const).map((k) => {
              const v = strength[k];
              const d = Math.round(v - baseStrength[k]);
              return (
                <div key={k} className="pd-attr">
                  <span>{{ goalkeeping: "Goleiro", defense: "Defesa", midfield: "Meio-campo", attack: "Ataque" }[k]}</span>
                  <div className="pd-bar"><div style={{ width: `${Math.min(100, v)}%`, background: v >= 78 ? "#34d399" : v >= 70 ? "#a3e635" : "#facc15" }} /></div>
                  <b>{v}{d ? <small style={{ color: d > 0 ? "#34d399" : "#f87171" }}> {d > 0 ? `+${d}` : d}</small> : null}</b>
                </div>
              );
            })}
          </div>

          <AdviceCard title="🧠 Assistente técnico" items={advice} />

          <div className="tabs tb-tabs">
            {(
              [
                ["style", "Estilo"],
                ["instructions", "Instruções"],
                ["roles", "Funções"],
                ["setpieces", "Capitão e bola parada"],
                ["plan", "Plano de jogo"],
                ["opponent", "Adversário"],
                ["history", "Histórico"],
              ] as const
            ).map(([k, v]) => (
              <button key={k} className={panel === k ? "active" : ""} onClick={() => setPanel(k)}>{v}</button>
            ))}
          </div>

          {panel === "style" && (
            <div className="card">
              <div className="tb-styles">
                {STYLES.map((s) => (
                  <button key={s.id} className={`tb-style ${(tactics.style ?? "balanced") === s.id ? "active" : ""}`} onClick={() => save({ tactics: s.patch })}>
                    <span className="tb-style-ico">{s.icon}</span>
                    <b>{STYLE_NAME[s.id]}</b>
                    <span className="muted small">{s.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {panel === "instructions" && (
            <div className="card">
              {INSTRUCTIONS.map((ins) => {
                const cur = (tactics[ins.key] ?? (ins.key === "marking" ? "zonal" : ins.key === "offsideTrap" ? false : undefined)) as string | number | boolean;
                const sel = ins.options.find((o) => o.value === cur);
                return (
                  <div key={ins.key} className="tb-ins">
                    <div className="tb-ins-head">
                      <b>{ins.title}</b>
                      <span className="muted small">{sel?.desc}</span>
                    </div>
                    <div className="segmented tb-seg" style={{ gridTemplateColumns: `repeat(${ins.options.length}, 1fr)` }}>
                      {ins.options.map((o) => (
                        <button key={String(o.value)} className={o.value === cur ? "active" : ""} title={o.desc} onClick={() => save({ tactics: { [ins.key]: o.value } as Partial<Tactics> })}>
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {panel === "roles" && (
            <div className="card">
              <p className="muted small">A função muda de quais lances o jogador participa: quem cruza, quem finaliza, quem desarma.</p>
              <table className="data tb-roles">
                <tbody>
                  {slots.map((pos, i) => {
                    const opts = rolesFor(pos);
                    const p = byId.get(lineup[i]);
                    if (!opts.length || !p) return null;
                    return (
                      <tr key={i}>
                        <td className="muted">{POSITION_LABEL[pos]}</td>
                        <td>{p.name}</td>
                        <td>
                          <select value={tactics.roles?.[i] ?? ""} onChange={(e) => save({ tactics: { roles: { ...tactics.roles, [i]: (e.target.value || undefined) as Role } } })}>
                            <option value="">Padrão</option>
                            {opts.map((r) => <option key={r} value={r}>{ROLE_INFO[r].label} — {ROLE_INFO[r].desc}</option>)}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {panel === "setpieces" && (
            <div className="card">
              {(
                [
                  ["captain", "🅲 Capitão", "Liderança ajuda o time a não desabar depois de sofrer gol"],
                  ["penalty", "Pênaltis", ""],
                  ["freeKick", "Faltas", ""],
                  ["corner", "Escanteios", ""],
                ] as const
              ).map(([k, label, desc]) => {
                const value = k === "captain" ? tactics.captain : team.setPieces?.[k];
                return (
                  <div key={k} className="tb-ins">
                    <div className="tb-ins-head"><b>{label}</b><span className="muted small">{desc}</span></div>
                    <select
                      value={value ?? ""}
                      onChange={(e) =>
                        k === "captain"
                          ? save({ tactics: { captain: e.target.value || undefined } })
                          : save({ setPieces: { ...team.setPieces, [k]: e.target.value || undefined } })
                      }
                    >
                      <option value="">Automático</option>
                      {lineup.map((id) => byId.get(id)).filter((p): p is Player => !!p).map((p) => (
                        <option key={p.id} value={p.id}>{p.name} ({POSITION_LABEL[p.position]})</option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          )}

          {panel === "plan" && <PlanPanel plan={tactics.plan} onChange={(plan) => save({ tactics: { plan } })} base={tactics.mentality} />}

          {panel === "opponent" && <OpponentPanel career={career} team={team} />}

          {panel === "history" && <HistoryPanel career={career} />}
        </div>
      </div>

      {detail && <PlayerDetail player={detail} clubId={career.userClubId} career={career} status={status} onClose={() => setDetail(null)} />}
    </div>
  );
}

function AdviceCard({ title, items }: { title: string; items: Advice[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 5);
  const icon = { bad: "⛔", warn: "⚠️", good: "✅", info: "💡" };
  return (
    <div className="card">
      <div className="card-title">
        <h3>{title}</h3>
        {items.length > 5 && <button className="btn-link small" onClick={() => setAll(!all)}>{all ? "ver menos" : `ver todos (${items.length})`}</button>}
      </div>
      <div className="alerts">
        {shown.map((a, i) => (
          <div key={i} className={`alert-row tone-${a.tone}`}>
            <span>{icon[a.tone]}</span>
            <span>{a.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function PlanPanel({ plan, onChange, base }: { plan?: GamePlan; onChange: (p: GamePlan | undefined) => void; base: Mentality }) {
  const p = plan ?? {};
  const row = (label: string, fromKey: "losingFrom" | "drawingFrom" | "winningFrom", mKey: "losingMentality" | "drawingMentality" | "winningMentality", def: number, defM: Mentality) => {
    const on = p[fromKey] !== undefined;
    return (
      <div className="tb-ins">
        <div className="tb-ins-head">
          <label><input type="checkbox" checked={on} onChange={(e) => onChange({ ...p, [fromKey]: e.target.checked ? def : undefined, [mKey]: e.target.checked ? defM : undefined })} /> <b>{label}</b></label>
        </div>
        {on && (
          <div className="controls">
            <span className="muted small">a partir dos</span>
            <input type="number" min={1} max={90} value={p[fromKey]} onChange={(e) => onChange({ ...p, [fromKey]: Math.max(1, Math.min(90, Number(e.target.value) || def)) })} style={{ width: 70 }} />
            <span className="muted small">minutos, jogar</span>
            <select value={p[mKey]} onChange={(e) => onChange({ ...p, [mKey]: Number(e.target.value) as Mentality })}>
              {MENT.map((m) => <option key={m} value={m}>{MENTALITY_LABEL[m]}</option>)}
            </select>
          </div>
        )}
      </div>
    );
  };
  return (
    <div className="card">
      <p className="muted small">
        O time muda de postura sozinho conforme o placar, inclusive nos jogos que você só simula. Sem plano, o assistente decide (mais ofensivo perdendo depois dos 66 min, mais fechado vencendo depois dos 74 min). Postura inicial: <b>{MENTALITY_LABEL[base]}</b>.
      </p>
      {row("Se estiver perdendo", "losingFrom", "losingMentality", 65, 1)}
      {row("Se estiver empatando", "drawingFrom", "drawingMentality", 75, 1)}
      {row("Se estiver vencendo", "winningFrom", "winningMentality", 75, -1)}
      {plan && <button className="btn-link small" onClick={() => onChange(undefined)}>voltar ao automático</button>}
    </div>
  );
}

function OpponentPanel({ career, team }: { career: WorldCareer; team: TeamData }) {
  const f = nextUserFixture(career);
  const [result, setResult] = useState<{ label: string; w: number; d: number; l: number; gf: number; ga: number }[] | null>(null);
  const [running, setRunning] = useState(false);
  const cancel = useRef(false);
  useEffect(() => () => void (cancel.current = true), []);
  if (!f) return <div className="card"><p className="muted">Sem próximo jogo marcado.</p></div>;
  const home = f.home === career.userClubId;
  const oppId = home ? f.away : f.home;
  const opp = squadOf(WORLD, career, oppId);
  const oppStatus = career.status[oppId];
  const oppOut = unavailable(oppStatus);
  const mine = strengthOf(team, team.tactics, team.lineup, career.status[career.userClubId]?.condition);
  const theirs = strengthOf(opp, opp.tactics, opp.lineup, oppStatus?.condition);
  const key = [...opp.players].filter((p) => !oppOut.has(p.id)).sort((a, b) => overall(b) - overall(a)).slice(0, 3);
  const recent = career.fixtures
    .filter((x) => x.s && (x.home === oppId || x.away === oppId))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5)
    .map((x) => {
      const [g, c] = x.home === oppId ? [x.s!.h, x.s!.a] : [x.s!.a, x.s!.h];
      return g > c ? "W" : g < c ? "L" : "D";
    });
  const tips = adviseVsOpponent(mine, theirs, opp, team, team.lineup);

  const runTest = () => {
    setRunning(true);
    setResult(null);
    cancel.current = false;
    const c = structuredClone(career);
    const fx = c.fixtures.find((x) => x.id === f.id)!;
    const prepared = prepareMatch(WORLD, c, fx);
    const variants: { label: string; patch: Partial<Tactics> }[] = [
      { label: "Tática atual", patch: {} },
      { label: "Mais ofensiva", patch: { mentality: Math.min(2, team.tactics.mentality + 1) as Mentality } },
      { label: "Mais defensiva", patch: { mentality: Math.max(-2, team.tactics.mentality - 1) as Mentality } },
      { label: team.tactics.style === "counter" ? "Tiki-taka" : "Contra-ataque", patch: team.tactics.style === "counter" ? { style: "tiki-taka", passingStyle: "short" } : { style: "counter", passingStyle: "direct", defensiveLine: "low" } },
    ];
    const N = 150;
    const acc = variants.map((v) => ({ label: v.label, w: 0, d: 0, l: 0, gf: 0, ga: 0 }));
    let vi = 0;
    let i = 0;
    const step = () => {
      if (cancel.current) return;
      for (let k = 0; k < 30 && vi < variants.length; k++) {
        const v = variants[vi];
        const mineSetup = home ? prepared.home : prepared.away;
        const patched = { ...mineSetup, tactics: { ...mineSetup.tactics, ...v.patch } };
        const [h, a] = home ? [patched, prepared.away] : [prepared.home, patched];
        const r = simulateMatch(h, a, "statistical", 1000 + i, { ...prepared.options, condition: prepared.options.condition });
        const [g, cc] = home ? [r.home.stats.goals, r.away.stats.goals] : [r.away.stats.goals, r.home.stats.goals];
        const won = r.winner ? (r.winner === "home") === home : null;
        if (won === true || (won === null && g > cc)) acc[vi].w++;
        else if (won === false || g < cc) acc[vi].l++;
        else acc[vi].d++;
        acc[vi].gf += g;
        acc[vi].ga += cc;
        if (++i >= N) {
          i = 0;
          vi++;
        }
      }
      if (vi < variants.length) setTimeout(step, 0);
      else {
        setResult(acc);
        setRunning(false);
      }
    };
    setTimeout(step, 0);
  };

  const bar = (label: string, a: number, b: number) => (
    <div className="tb-vs" key={label}>
      <b>{a}</b>
      <div className="tb-vs-bar">
        <div style={{ width: `${(a / (a + b)) * 100}%`, background: WORLD.clubs[career.userClubId]?.colors.primary }} />
        <div style={{ width: `${(b / (a + b)) * 100}%`, background: WORLD.clubs[oppId]?.colors.primary }} />
      </div>
      <b>{b}</b>
      <span className="muted small">{label}</span>
    </div>
  );

  return (
    <div className="card">
      <div className="card-title">
        <div className="club-cell"><Crest id={oppId} size="small" /><div><h3 style={{ margin: 0 }}>{WORLD.clubs[oppId]?.name}</h3><span className="muted small">{home ? "em casa" : "fora"} · {opp.tactics.formation} · {STYLE_NAME[opp.tactics.style ?? "balanced"]} · força {avgStrength(opp).toFixed(1)}</span></div></div>
        <span className="form-strip">{recent.map((r, i) => <span key={i} className={`form form-${r}`}>{{ W: "V", D: "E", L: "D" }[r]}</span>)}</span>
      </div>
      {bar("Goleiro", mine.goalkeeping, theirs.goalkeeping)}
      {bar("Defesa", mine.defense, theirs.defense)}
      {bar("Meio", mine.midfield, theirs.midfield)}
      {bar("Ataque", mine.attack, theirs.attack)}
      <h4 style={{ marginTop: 12 }}>Jogadores-chave</h4>
      <div className="chips">{key.map((p) => <span key={p.id} className="chip"><span className={ovrClass(overall(p))}>{overall(p)}</span> {p.name} · {POSITION_LABEL[p.position]}</span>)}</div>
      {oppOut.size > 0 && <p className="small">Desfalques: {[...oppOut].map((id) => opp.players.find((p) => p.id === id)?.name).filter(Boolean).join(", ")}</p>}
      <div className="alerts" style={{ marginTop: 8 }}>
        {tips.map((t, i) => <div key={i} className={`alert-row tone-${t.tone}`}><span>{{ bad: "⛔", warn: "⚠️", good: "✅", info: "💡" }[t.tone]}</span><span>{t.text}</span></div>)}
      </div>
      <div className="controls" style={{ marginTop: 12 }}>
        <button className="btn-primary" disabled={running} onClick={runTest}>{running ? "Simulando…" : "🧪 Teste rápido (150 jogos por opção)"}</button>
      </div>
      {result && (
        <table className="data" style={{ marginTop: 10 }}>
          <thead><tr><th>Opção</th><th>V</th><th>E</th><th>D</th><th>Gols</th></tr></thead>
          <tbody>
            {result.map((r, i) => {
              const n = r.w + r.d + r.l || 1;
              const best = result.every((o) => (o.w * 3 + o.d) <= (r.w * 3 + r.d));
              return (
                <tr key={i} className={best ? "mine" : ""}>
                  <td>{r.label}{best ? " ⭐" : ""}</td>
                  <td>{Math.round((r.w / n) * 100)}%</td>
                  <td>{Math.round((r.d / n) * 100)}%</td>
                  <td>{Math.round((r.l / n) * 100)}%</td>
                  <td>{(r.gf / n).toFixed(1)} x {(r.ga / n).toFixed(1)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

function HistoryPanel({ career }: { career: WorldCareer }) {
  const games = [...(career.archive ?? []), ...career.fixtures].filter((f) => f.s && f.tac && (f.home === career.userClubId || f.away === career.userClubId));
  const by = new Map<string, { n: number; w: number; d: number; l: number; gf: number; ga: number }>();
  for (const f of games) {
    const mine = f.home === career.userClubId;
    const [g, c] = mine ? [f.s!.h, f.s!.a] : [f.s!.a, f.s!.h];
    const r = by.get(f.tac!) ?? { n: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
    r.n++;
    if (g > c) r.w++;
    else if (g < c) r.l++;
    else r.d++;
    r.gf += g;
    r.ga += c;
    by.set(f.tac!, r);
  }
  const rows = [...by.entries()].sort((a, b) => b[1].n - a[1].n);
  return (
    <div className="card">
      <p className="muted small">Aproveitamento de cada formação e estilo que você usou.</p>
      {rows.length ? (
        <table className="data">
          <thead><tr><th>Tática</th><th>J</th><th>V</th><th>E</th><th>D</th><th>Gols</th><th>Aprov.</th></tr></thead>
          <tbody>
            {rows.map(([k, r]) => (
              <tr key={k}>
                <td>{k}</td><td>{r.n}</td><td>{r.w}</td><td>{r.d}</td><td>{r.l}</td><td>{r.gf}:{r.ga}</td>
                <td><b>{Math.round(((r.w * 3 + r.d) / (r.n * 3)) * 100)}%</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">Ainda sem jogos registrados com tática (os jogos a partir de agora entram aqui).</p>
      )}
    </div>
  );
}

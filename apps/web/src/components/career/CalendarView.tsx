"use client";

import { useMemo, useState } from "react";
import type { WorldData } from "@seja/engine/world/clubs";
import { addDays, fmtDate, weekday } from "@seja/engine/world/dates";
import { isTransferWindowOpen } from "@seja/engine/world/career";
import type { Fixture, WorldCareer } from "@seja/engine/world/types";
import CompetitionLogo from "./CompetitionLogo";
import Crest from "./Crest";

interface Props {
  world: WorldData;
  career: WorldCareer;
  onOpenFixture: (f: Fixture) => void;
}

type Item = Fixture & { year: number; compName: string; phaseName: string; archived?: boolean };

const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const WEEK = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export default function CalendarView({ world, career, onOpenFixture }: Props) {
  const [mode, setMode] = useState<"month" | "list">("month");
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [comp, setComp] = useState("");
  const [period, setPeriod] = useState<"all" | "past" | "next">("all");
  const [month, setMonth] = useState(career.date.slice(0, 7));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const user = career.userClubId;
  const mine = (f: Fixture) => f.home === user || f.away === user;
  const name = (id: string) => world.clubs[id]?.name ?? id;
  const short = (id: string) => world.clubs[id]?.shortName ?? id;
  const venue = (f: Fixture) => (f.home === user ? "Casa" : "Fora");

  const items: Item[] = useMemo(() => {
    const current = career.fixtures.map((f) => {
      const c = career.comps.find((x) => x.id === f.comp);
      const ph = c?.def.phases[f.phase];
      const leg = f.leg ? ` (${f.leg === 1 ? "ida" : "volta"})` : "";
      return { ...f, year: career.year, compName: c?.def.short ?? f.comp, phaseName: ph ? (ph.type === "knockout" ? `${ph.name}${leg}` : `${ph.name} · rodada ${f.round}`) : "" };
    });
    const archived = (career.archive ?? []).map((f) => ({ ...f, archived: true }));
    return [...archived, ...current].sort((a, b) => a.date.localeCompare(b.date));
  }, [career]);

  const comps = [...new Set(items.map((i) => i.compName))];
  const filtered = items.filter(
    (f) =>
      (scope === "all" || mine(f)) &&
      (!comp || f.compName === comp) &&
      (period === "all" || (period === "past" ? !!f.s : !f.s)),
  );

  const result = (f: Fixture) => {
    if (!f.s) return null;
    const pens = f.s.ph !== undefined ? ` (${f.s.ph}-${f.s.pa} pên.)` : f.s.et ? " (prorr.)" : "";
    return `${f.s.h} x ${f.s.a}${pens}`;
  };
  const outcome = (f: Fixture) => {
    if (!f.s || !mine(f)) return "";
    const [g, c] = f.home === user ? [f.s.h, f.s.a] : [f.s.a, f.s.h];
    if (g !== c) return g > c ? "W" : "L";
    if (f.s.ph !== undefined) return (f.home === user ? f.s.ph > f.s.pa! : f.s.pa! > f.s.ph) ? "W" : "L";
    return "D";
  };

  const row = (f: Item) => {
    const o = outcome(f);
    return (
      <button key={`${f.year}-${f.id}`} className={`cal-row wide ${o} ${mine(f) ? "is-mine" : ""} ${f.date === career.date && !f.s ? "today" : ""}`} onClick={() => f.r && onOpenFixture(f)} disabled={!f.r}>
        <span className="muted small">{fmtDate(f.date)}</span>
        <span className="small">
          <CompetitionLogo id={f.comp} name={f.compName} size="xs" />
          <b>{f.compName}</b> · {f.phaseName}{mine(f) && ` · ${venue(f)}`}
        </span>
        <span className="cal-match">
          <span className="cal-team"><Crest id={f.home} size="xs" />{name(f.home)}</span>
          <b>{result(f) ?? "x"}</b>
          <span className="cal-team"><Crest id={f.away} size="xs" />{name(f.away)}</span>
        </span>
        <span className="small muted">{f.r ? "ver relatório" : f.s ? "" : f.date === career.date ? "hoje" : ""}</span>
      </button>
    );
  };

  // ---------- grade do mês ----------
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`;
  const gridStart = addDays(first, -weekday(first));
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const byDay = new Map<string, Item[]>();
  for (const f of filtered) byDay.set(f.date, [...(byDay.get(f.date) ?? []), f]);
  const shiftMonth = (d: number) => {
    const dt = new Date(Date.UTC(y, m - 1 + d, 1));
    setMonth(dt.toISOString().slice(0, 7));
    setSelectedDay(null);
  };
  const dayItems = selectedDay ? byDay.get(selectedDay) ?? [] : [];

  const next = filtered.find((f) => !f.s && mine(f));
  const last = [...filtered].reverse().find((f) => f.s && mine(f));

  return (
    <div className="card">
      <div className="setup-head">
        <h3>Calendário</h3>
        <span className={`tag ${isTransferWindowOpen(career.date) ? "green" : ""}`}>
          Janela de transferências {isTransferWindowOpen(career.date) ? "aberta" : "fechada"}
        </span>
        <div className="controls">
          <button className={`btn-secondary ${mode === "month" ? "active" : ""}`} onClick={() => setMode("month")}>📅 Mês</button>
          <button className={`btn-secondary ${mode === "list" ? "active" : ""}`} onClick={() => setMode("list")}>☰ Lista</button>
        </div>
      </div>

      <div className="controls cal-filters">
        <select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
          <option value="mine">Só os meus jogos</option>
          <option value="all">Todos os jogos</option>
        </select>
        <select value={comp} onChange={(e) => setComp(e.target.value)}>
          <option value="">Todas as competições</option>
          {comps.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>
          <option value="all">Resultados e próximos</option>
          <option value="past">Só resultados</option>
          <option value="next">Só próximos jogos</option>
        </select>
        {last && <span className="small muted">Último: {short(last.home)} {result(last)} {short(last.away)}</span>}
        {next && <span className="small muted">Próximo: {fmtDate(next.date, false)} · {short(next.home)} x {short(next.away)}</span>}
      </div>

      {mode === "month" ? (
        <>
          <div className="cal-nav">
            <button className="btn-secondary" onClick={() => shiftMonth(-1)}>◀</button>
            <b>{MONTHS[m - 1]} {y}</b>
            <button className="btn-secondary" onClick={() => shiftMonth(1)}>▶</button>
            <button className="btn-link" onClick={() => { setMonth(career.date.slice(0, 7)); setSelectedDay(career.date); }}>hoje</button>
          </div>
          <div className="cal-grid">
            {WEEK.map((d) => <div key={d} className="cal-head">{d}</div>)}
            {days.map((d) => {
              const list = byDay.get(d) ?? [];
              const inMonth = d.startsWith(month);
              return (
                <button
                  key={d}
                  className={`cal-day ${inMonth ? "" : "other"} ${d === career.date ? "today" : ""} ${d === selectedDay ? "selected" : ""}`}
                  onClick={() => setSelectedDay(d)}
                >
                  <span className="cal-num">{Number(d.slice(8))}</span>
                  {list.slice(0, 4).map((f) => (
                    <span key={f.id} className={`cal-chip ${outcome(f)} ${mine(f) ? "is-mine" : ""}`} title={`${f.compName}: ${name(f.home)} x ${name(f.away)}`}>
                      <span className="cal-chip-meta">
                        <CompetitionLogo id={f.comp} name={f.compName} size="xs" />
                        {f.compName}{mine(f) && ` · ${venue(f)}`}
                      </span>
                      <span className="cal-chip-match">
                        {mine(f) ? (
                          <>
                           <Crest id={f.home === user ? f.away : f.home} size="xs" />
                           <span>{short(f.home === user ? f.away : f.home)}</span>
                          </>
                        ) : (
                          <>
                           <Crest id={f.home} size="xs" />
                           <span>{short(f.home)}</span>
                           <span className="muted">x</span>
                           <Crest id={f.away} size="xs" />
                           <span>{short(f.away)}</span>
                          </>
                        )}
                        {f.s ? <span>{f.s.h}-{f.s.a}</span> : null}
                      </span>
                    </span>
                  ))}
                  {list.length > 4 && <span className="muted small">+{list.length - 4}</span>}
                </button>
              );
            })}
          </div>
          {selectedDay && (
            <div className="cal-day-list">
              <h4>{fmtDate(selectedDay)}</h4>
              {dayItems.length ? dayItems.map(row) : <p className="muted">Sem jogos neste dia.</p>}
            </div>
          )}
        </>
      ) : (
        <div className="cal-list">
          {filtered.length ? (
            [...new Set(filtered.map((f) => f.date.slice(0, 7)))].map((ym) => (
              <div key={ym}>
                <h4 className="cal-month">{MONTHS[Number(ym.slice(5)) - 1]} {ym.slice(0, 4)}</h4>
                {filtered.filter((f) => f.date.startsWith(ym)).map(row)}
              </div>
            ))
          ) : (
            <p className="muted">Nenhum jogo com esses filtros.</p>
          )}
        </div>
      )}
      <p className="muted small">Jogos de temporadas anteriores ficam no histórico (sem o relatório completo). O relatório completo existe para os seus jogos da temporada atual.</p>
    </div>
  );
}

"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { POSITION_LABEL, overall, type MatchResult, type Player, type TeamData } from "@seja/engine";
import { playerValue } from "@seja/engine/career";
import { YELLOW_LIMIT, cardsOf, unavailable, type SquadStatus } from "@seja/engine/season";
import { squadOf } from "@seja/engine/world/clubs";
import { START_TODAY, avgStrength, compName, isTransferWindowOpen, marketList, nextUserFixture, type Offer } from "@seja/engine/world/career";
import { fmtDate } from "@seja/engine/world/dates";
import { sortRows } from "@seja/engine/world/competition";
import { isCommitted, reservedBudget } from "@seja/engine/world/transfers";
import type { CompKind, CompState, Fixture, WorldCareer } from "@seja/engine/world/types";
import { WORLD, brazilianLeagueClubs, competitionsOf, leagueClubs, serieAClubs } from "@seja/data";
import MatchReport from "../MatchReport";
import { ovrClass } from "../format";
import CompetitionView from "./CompetitionView";
import PreMatch from "./PreMatch";
import TacticsBoard from "./TacticsBoard";
import CalendarView from "./CalendarView";
import CareerHistory from "./CareerHistory";
import Crest from "./Crest";
import CompetitionLogo from "./CompetitionLogo";
import { leagueZone } from "./leagueZones";
import { EMPTY_FILTER, PlayerFilterBar, SortTh, usePlayerFilter, type PlayerFilterState } from "../PlayerFilter";
import PlayerDetail from "./PlayerDetail";
import type { CareerAction, PreparedMatch } from "@/lib/career-api";
import MultiplayerLiveMatch from "./MultiplayerLiveMatch";
import { LiveMatch } from "../LiveMatch";
import { PlayerTransferActions, TransferInbox, type TransferControls } from "./Transfers";

interface Props {
  career: WorldCareer | null;
  onCreate: (year: 2026 | 2027, clubId: string) => Promise<void>;
  onAction: (action: CareerAction) => Promise<{ state: WorldCareer; version: number; result?: MatchResult; userFixtureId?: string; prepared?: PreparedMatch; notice?: string }>;
  onReady: (fixtureId: string, ready?: boolean) => Promise<void>;
  /** Partida em que este técnico já marcou "pronto" (multiplayer). */
  readyFixtureId?: string | null;
  onStartLive?: (fixtureId: string) => Promise<{ liveId: string }>;
  creationMode?: "solo" | "multiplayer";
  /** Volta para a tela inicial das carreiras (só faz sentido na criação, antes de haver uma carreira). */
  onBack?: () => void;
}

type Tab = "home" | "calendar" | "comps" | "tactics" | "squad" | "others" | "market" | "club" | "history";

export default function CareerHome({ career, onCreate, onAction, onReady, readyFixtureId = null, onStartLive, creationMode, onBack }: Props) {
  if (!career) return <StartScreen onStart={onCreate} creationMode={creationMode} onBack={onBack} />;
  return <Dashboard career={career} onAction={onAction} onReady={onReady} readyFixtureId={readyFixtureId} onStartLive={onStartLive} onBack={onBack} />;
}

const stripAccents = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function StartScreen({
  onStart,
  creationMode = "solo",
  onBack,
}: {
  onStart: (year: 2026 | 2027, clubId: string) => Promise<void>;
  creationMode?: "solo" | "multiplayer";
  onBack?: () => void;
}) {
  const [year, setYear] = useState<2026 | 2027>(2026);
  /** Clube clicado: abre o modal com mais informações e o botão para começar a carreira. */
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  /** Divisão em foco em cada país com mais de uma (hoje só o Brasil); evita listar Série A/B/C juntas. */
  const [division, setDivision] = useState<Record<string, string>>({});
  const byCountry = useMemo(
    () =>
      (
        [
          { country: "Brasil", flag: "br", divisions: [["brasileirao-a", "Série A"], ["brasileirao-b", "Série B"], ["brasileirao-c", "Série C"]] },
          { country: "Inglaterra", flag: "gb-eng", divisions: [["premier-league", "Premier League"]] },
          { country: "Espanha", flag: "es", divisions: [["laliga", "LaLiga"]] },
          { country: "Portugal", flag: "pt", divisions: [["liga-portugal", "Liga Portugal"]] },
        ] as const
      ).map(({ country, flag, divisions }) => ({
        country,
        flag,
        divisions: divisions.map(([compId, label]) => ({
          compId,
          label,
          clubs: leagueClubs(year, compId)
            .map((id) => ({ id, strength: avgStrength(squadOf(WORLD, null, id)) }))
            .sort((a, b) => b.strength - a.strength),
        })),
      })),
    [year],
  );

  const query = stripAccents(search.trim());
  const matches = useMemo(
    () =>
      query
        ? byCountry
            .flatMap(({ divisions }) => divisions.flatMap(({ clubs }) => clubs))
            .filter(({ id }) => stripAccents(WORLD.clubs[id].name).includes(query))
            .sort((a, b) => WORLD.clubs[a.id].name.localeCompare(WORLD.clubs[b.id].name))
        : [],
    [byCountry, query],
  );

  const clubCard = (id: string, strength: number) => {
    const meta = WORLD.clubs[id];
    return (
      <button key={id} className={`club-card ${previewId === id ? "active" : ""}`} onClick={() => setPreviewId(id)} style={{ borderTopColor: meta.colors.primary }}>
        <div className="club-top">
          <Crest id={id} size="small" />
          <b>{meta.name}</b>
          <span className="force"><span className={ovrClass(Math.round(strength))}>{strength.toFixed(1)}</span></span>
        </div>
        <span className="muted small">Técnico: {meta.coach ?? "—"}{meta.stadium ? ` · ${meta.stadium}` : ""}</span>
        <span className="small" style={{ color: "var(--text-2)" }}>{competitionsOf(year, id).map((c) => c.short).join(" · ")}</span>
      </button>
    );
  };

  return (
    <>
    <div className="card start-hero">
          {onBack && <button className="btn-secondary" onClick={onBack} style={{ marginBottom: 16 }}>← Voltar para minhas carreiras</button>}
          <h2>Comece uma carreira {creationMode === "multiplayer" ? "multiplayer" : "solo"}</h2>
      <p className="muted">
            {creationMode === "multiplayer"
              ? "Escolha seu clube. Depois de criar, convide amigos para comandarem outros clubes da mesma temporada."
              : "Assuma um clube brasileiro, inglês, espanhol ou português e dispute as competições da temporada."}
      </p>
      <h4>1. Quando começar</h4>
      <div className="start-options">
        <button className={`start-card ${year === 2026 ? "active" : ""}`} onClick={() => { setYear(2026); setPreviewId(null); }}>
          <b>📅 Temporada 2026</b>
          <span className="muted small">Começa em janeiro de 2026, com os participantes reais de cada competição de 2026.</span>
        </button>
        <button className={`start-card ${year === 2027 ? "active" : ""}`} onClick={() => { setYear(2027); setPreviewId(null); }}>
          <b>⏱ Data atual · {fmtDate(START_TODAY, false)}</b>
          <span className="muted small">Começa hoje, rumo à temporada 2027, com os classificados reais para 2027.</span>
        </button>
      </div>
      <h4>2. Escolha o clube</h4>
      <input className="pf-search" placeholder="🔍 Buscar clube pelo nome" value={search} onChange={(e) => setSearch(e.target.value)} style={{ marginBottom: 12 }} />
      {query ? (
        matches.length > 0 ? (
          <div className="club-grid">{matches.map(({ id, strength }) => clubCard(id, strength))}</div>
        ) : (
          <p className="muted small">Nenhum clube encontrado para &quot;{search}&quot;.</p>
        )
      ) : (
        byCountry.map(({ country, flag, divisions }) => {
          const current = divisions.find((d) => d.compId === division[country]) ?? divisions[0];
          return (
            <details key={country}>
              <summary>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="country-flag" src={`/flags/${flag}.png`} alt="" /> {country} <span className="muted small">({divisions.reduce((n, d) => n + d.clubs.length, 0)} clubes)</span>
              </summary>
              {divisions.length > 1 ? (
                <div className="chips" style={{ margin: "10px 0" }}>
                  {divisions.map((d) => (
                    <button key={d.compId} className={`chip ${d.compId === current.compId ? "active" : ""}`} onClick={() => setDivision((s) => ({ ...s, [country]: d.compId }))}>
                      <CompetitionLogo id={d.compId} name={d.label} /> {d.label}
                    </button>
                  ))}
                </div>
              ) : (
                <h5 style={{ margin: "10px 0 8px", display: "flex", alignItems: "center", gap: 8 }}>
                  <CompetitionLogo id={current.compId} name={current.label} size="lg" /> {current.label}
                </h5>
              )}
              <div className="club-grid">{current.clubs.map(({ id, strength }) => clubCard(id, strength))}</div>
            </details>
          );
        })
      )}
      <p className="muted small" style={{ marginTop: 12 }}>Elencos e notas do EA SPORTS FC 27 (dezembro de 2026) quando disponíveis. Os demais usam pesquisa, dados anteriores ou estimativas.</p>
    </div>
    {previewId && (
      <ClubPreviewModal
        id={previewId}
        year={year}
        onClose={() => setPreviewId(null)}
        onStart={() => void onStart(year, previewId)}
      />
    )}
    </>
  );
}

/** Modal aberto ao clicar num clube na escolha de carreira: detalhes do time e o botão para começar. */
function ClubPreviewModal({
  id,
  year,
  onClose,
  onStart,
}: {
  id: string;
  year: 2026 | 2027;
  onClose: () => void;
  onStart: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const meta = WORLD.clubs[id];
  const squad = squadOf(WORLD, null, id);
  const strength = avgStrength(squad);
  const comps = competitionsOf(year, id);
  const topPlayers = [...squad.players].sort((a, b) => overall(b) - overall(a)).slice(0, 8);
  const country = COUNTRY_INFO[meta.country];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={meta.name}>
        <div className="pd-head" style={{ ["--club" as string]: meta.colors.primary }}>
          <Crest id={id} size="lg" />
          <div className="pd-title">
            <h2>{meta.name}</h2>
            <div className="pd-sub">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {country && <img className="country-flag" src={`/flags/${country.flag}.png`} alt="" />}
              {country?.name ?? meta.country}
              {meta.stadium && <> · {meta.stadium}</>}
              {meta.coach && <> · técnico: {meta.coach}</>}
            </div>
          </div>
          <div className="pd-ovr">
            <span className={ovrClass(Math.round(strength))}>{strength.toFixed(1)}</span>
            <small>FORÇA</small>
          </div>
          <button className="btn-link pd-close" onClick={onClose} aria-label="Fechar">✕</button>
        </div>

        <div className="pd-body" style={{ gridTemplateColumns: "1fr" }}>
          <div>
            <h4>Competições da temporada</h4>
            <div className="chips">
              {comps.map((c) => (
                <span key={c.id} className="chip">
                  <CompetitionLogo id={c.id} name={c.short} /> {c.short}
                </span>
              ))}
            </div>

            <h4 style={{ marginTop: 14 }}>Principais jogadores</h4>
            <table className="data">
              <thead><tr><th>Jogador</th><th>Pos</th><th>Idade</th><th>OVR</th></tr></thead>
              <tbody>
                {topPlayers.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>{POSITION_LABEL[p.position]}</td>
                    <td>{p.age}</td>
                    <td><span className={ovrClass(overall(p))}>{overall(p)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="controls" style={{ marginTop: 16 }}>
              <button className="btn-primary" onClick={onStart}>Começar carreira no {meta.name}</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Dashboard({
  career,
  onAction,
  onReady,
  readyFixtureId,
  onStartLive,
  onBack,
}: {
  career: WorldCareer;
  onAction: Props["onAction"];
  onReady: Props["onReady"];
  readyFixtureId: string | null;
  onStartLive?: Props["onStartLive"];
  onBack?: Props["onBack"];
}) {
  const [tab, setTab] = useState<Tab>("home");
  const [compId, setCompId] = useState(nextUserFixture(career)?.comp ?? career.comps[0]?.id ?? "");
  const [viewing, setViewing] = useState<MatchResult | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  /** Tela do jogo: aberta ao jogar/simular/abrir um resultado a partir do Início. */
  const [matchScreen, setMatchScreen] = useState<{ fixtureId: string } | null>(null);
  const [liveId, setLiveId] = useState<string | null>(null);
  /** Carreira solo (ou humano x IA): a partida roda no navegador, como no Amistoso. */
  const [liveSolo, setLiveSolo] = useState<{ fixtureId: string; prepared: PreparedMatch } | null>(null);
  /** Pré-jogo: escalação e tática antes de jogar ou simular. */
  const [preMatch, setPreMatch] = useState<string | null>(null);
  const world = WORLD;
  useEffect(() => {
    if (!msg) return;
    const timer = window.setTimeout(() => setMsg(""), 6_000);
    return () => window.clearTimeout(timer);
  }, [msg]);
  const me = world.clubs[career.userClubId];
  const squad = squadOf(world, career, career.userClubId);
  const next = nextUserFixture(career);
  const seasonOver = career.comps.every((x) => x.done);
  const pendingOffers = career.transferOffers?.filter((offer) => offer.status === "pending" && offer.turnClubId === career.userClubId).length ?? 0;

  const act = async (action: CareerAction) => {
    setBusy(true);
    setMsg("");
    try {
      const result = await onAction(action);
      if (result.notice) setMsg(result.notice);
      return result;
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Não foi possível salvar a ação");
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  const goToNextMatch = () => {
    setViewing(null);
    void act({ type: "advance" }).then((result) => {
      if (result?.userFixtureId) {
        setPreMatch(result.userFixtureId);
        window.scrollTo({ top: 0 });
      }
    });
  };

  const quickSim = (f: Fixture, mode: "detailed" | "statistical" = "detailed") => {
    setPreMatch(null);
    setViewing(null);
    setMatchScreen({ fixtureId: f.id });
    void act({ type: "simulate", fixtureId: f.id, mode }).then((result) => result?.result && setViewing(result.result));
  };

  const watch = (f: Fixture) => {
    setPreMatch(null);
    const humans = career.humanClubIds ?? [career.userClubId];
    if (onStartLive && humans.includes(f.home) && humans.includes(f.away)) {
      void onStartLive(f.id)
        .then(({ liveId: id }) => {
          setLiveId(id);
          setMatchScreen({ fixtureId: f.id });
        })
        .catch((error: unknown) => setMsg(error instanceof Error ? error.message : "Não foi possível iniciar a partida"));
      return;
    }
    // Contra a IA: a partida roda animada no próprio navegador (como no Amistoso).
    setViewing(null);
    setMatchScreen({ fixtureId: f.id });
    void act({ type: "prepareLive", fixtureId: f.id })
      .then((result) => result?.prepared && setLiveSolo({ fixtureId: f.id, prepared: result.prepared }))
      .catch((error: unknown) => setMsg(error instanceof Error ? error.message : "Não foi possível iniciar a partida"));
  };

  const exitMatch = () => {
    setMatchScreen(null);
    setLiveId(null);
    setLiveSolo(null);
    setViewing(null);
    setTab("home");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openResult = (f: Fixture) => {
    if (!f.r) return;
    setViewing(f.r);
    setMatchScreen({ fixtureId: f.id });
    window.scrollTo({ top: 0 });
  };

  const newSeason = () => void act({ type: "endSeason" });

  const status = career.status[career.userClubId];
  const out = unavailable(status);
  const userFixtures = career.fixtures.filter((f) => f.home === career.userClubId || f.away === career.userClubId).sort((a, b) => a.date.localeCompare(b.date));
  const played = userFixtures.filter((f) => f.s);
  const upcoming = userFixtures.filter((f) => !f.s);
  const recordFor = (fixtures: typeof played) =>
    fixtures.reduce(
      (record, fixture) => {
        const scored = fixture.home === career.userClubId ? fixture.s!.h : fixture.s!.a;
        const conceded = fixture.home === career.userClubId ? fixture.s!.a : fixture.s!.h;
        record.played += 1;
        record.goalsFor += scored;
        record.goalsAgainst += conceded;
        if (scored > conceded) record.wins += 1;
        else if (scored === conceded) record.draws += 1;
        else record.losses += 1;
        return record;
      },
      { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 },
    );
  const careerRecord = recordFor([...(career.archive ?? []), ...played]);
  const shortComp = (id: string) => career.comps.find((x) => x.id === id)?.def.short ?? id;

  // tabela da competição do jogo atual (o próximo; sem próximo, o último disputado)
  const focus = clubFocus(career, career.userClubId);
  const focusPosition = focus?.rows?.find(({ r }) => r.id === career.userClubId)?.pos;
  const isActiveComp = (id: string) => career.comps.some((x) => x.id === id && !x.done);
  const alerts: { icon: string; text: string; tag: string; tone: string }[] = [];
  for (const p of squad.players) {
    const cards = cardsOf(status, p.id);
    const hanging = cards.yellows.filter((y) => y.n >= YELLOW_LIMIT - 1 && isActiveComp(y.comp));
    if (status?.injured[p.id]) alerts.push({ icon: "🚑", text: p.name, tag: `lesão · ${status.injured[p.id]} jogo(s)`, tone: "red" });
    else if (cards.suspended.length) alerts.push({ icon: "🟥", text: p.name, tag: `suspenso · ${cards.suspended.map((x) => shortComp(x.comp)).join(", ")}`, tone: "red" });
    else if (hanging.length) alerts.push({ icon: "🟨", text: p.name, tag: `pendurado · ${hanging.map((x) => shortComp(x.comp)).join(", ")}`, tone: "gold" });
    else if (squad.lineup.includes(p.id) && (status?.condition[p.id] ?? 100) < 75) alerts.push({ icon: "😮‍💨", text: p.name, tag: `cansado · ${Math.round(status!.condition[p.id])}%`, tone: "blue" });
  }
  const opp = (f: Fixture) => world.clubs[f.home === career.userClubId ? f.away : f.home];
  const phaseName = (f: Fixture) => {
    const comp = career.comps.find((x) => x.id === f.comp);
    const ph = comp?.def.phases[f.phase];
    const leg = f.leg ? ` (${f.leg === 1 ? "ida" : "volta"})` : "";
    return ph ? (ph.type === "knockout" ? `${ph.name}${leg}` : `${ph.name} · rodada ${f.round}`) : "";
  };

  const preFixture = preMatch ? career.fixtures.find((x) => x.id === preMatch && !x.s) : undefined;
  useEffect(() => {
    const ownNext = nextUserFixture(career);
    if (career.multiplayer?.started && ownNext?.date === career.date && !ownNext.s) setPreMatch(ownNext.id);
  }, [career]);
  if (preFixture && !matchScreen) {
    return (
      <PreMatch
        career={career}
        fixture={preFixture}
        phaseName={phaseName(preFixture)}
        onChangePlan={(plan) => void act({ type: "setMatchPlan", plan: plan ? { fixtureId: preFixture.id, ...plan } : null })}
        onPlay={() => watch(preFixture)}
        onSimulate={() => quickSim(preFixture, "statistical")}
        onBack={() => setPreMatch(null)}
        onReady={career.multiplayer?.started ? () => void onReady(preFixture.id).then(() => { setMsg("Você está pronto. Aguarde os demais técnicos e o administrador."); setPreMatch(null); }) : undefined}
        ready={readyFixtureId === preFixture.id}
        onUnready={() => void onReady(preFixture.id, false).then(() => setMsg("Você não está mais pronto. Ajuste o time e marque de novo quando terminar."))}
      />
    );
  }

  if (matchScreen) {
    const f = career.fixtures.find((x) => x.id === matchScreen.fixtureId);
    const finished = !!f?.s;
    return (
      <div className="match-screen">
        <div className="match-screen-bar">
          <button className="btn-secondary" onClick={exitMatch}>
            ← Voltar ao clube
          </button>
          {f && (
            <div className="msb-info">
              <span className="comp-badge">{compName(career, f.comp)}</span>
              <span className="muted small">{phaseName(f)} · {fmtDate(f.date)}</span>
            </div>
          )}
          {finished && <button className="btn-primary" onClick={exitMatch}>Continuar ▸</button>}
        </div>
        {liveId ? (
          <MultiplayerLiveMatch liveId={liveId} onFinished={(result) => { setViewing(result); setLiveId(null); }} />
        ) : liveSolo ? (
          <LiveMatch
            key={liveSolo.fixtureId}
            prepared={liveSolo.prepared}
            onFinished={(result) => {
              void act({ type: "recordDetailedResult", fixtureId: liveSolo.fixtureId, result });
              setViewing(result);
              setLiveSolo(null);
            }}
            onExit={exitMatch}
          />
        ) : viewing ? (
          <MatchReport key={`${viewing.seed}-${viewing.home.teamId}`} result={viewing} summary />
        ) : (
          <div className="card"><p className="muted">Carregando a partida…</p></div>
        )}
      </div>
    );
  }

  return (
    <div>
      {onBack && <button className="btn-secondary" onClick={onBack} style={{ marginBottom: 16 }}>← Voltar para minhas carreiras</button>}
      <div className="career-hero" style={{ ["--club" as string]: me.colors.primary }}>
        <Crest id={career.userClubId} size="lg" />
        <div className="hero-info">
          <h2>{me.name}</h2>
          <span className="muted">{fmtDate(career.date)} · temporada {career.year}</span>
          <div className="hero-stats">
            <div className="hero-stat"><span>Orçamento</span><b>{career.budget.toFixed(1)} mi</b></div>
            <div className="hero-stat"><span>Força do elenco</span><b>{avgStrength(squad).toFixed(1)}</b></div>
            {focusPosition && focus && <div className="hero-stat"><span>{focus.title}</span><b>{focusPosition}º lugar</b></div>}
            <div className="hero-stat"><span>Títulos</span><b>{career.trophies.length ? `🏆 ${career.trophies.length}` : "—"}</b></div>
            <div className="hero-stat"><span>Mercado</span><b className={isTransferWindowOpen(career.date) ? "open" : "muted"}>{isTransferWindowOpen(career.date) ? "Aberto" : "Fechado"}</b></div>
          </div>
        </div>
      </div>
      {msg && <div className="toast toast-error" role="alert">{msg}</div>}

      <nav className="tabs">
        {(
          [
            ["home", "🏠 Início"],
            ["calendar", "📅 Calendário"],
            ["comps", "🏆 Competições"],
            ["tactics", "📋 Tática"],
            ["squad", "👥 Elenco"],
            ["others", "🔎 Outros elencos"],
            ["market", `💰 Mercado${pendingOffers ? ` (${pendingOffers})` : ""}`],
            ["club", "🏟️ Clube"],
            ["history", "📚 Histórico"],
          ] as const
        ).map(([k, v]) => (
          <button key={k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>{v}</button>
        ))}
      </nav>

      {tab === "home" && (
        <>
          <div className="dash">
            <div>
              <div className="card next-match">
                {next ? (
                  <>
                    <div className="nm-top">
                      <span className="comp-badge">{compName(career, next.comp)}</span>
                      <span className="muted small">{phaseName(next)}</span>
                      <span className={`tag ${next.date === career.date ? "green" : ""}`}>{next.date === career.date ? "Hoje" : fmtDate(next.date)}</span>
                    </div>
                    <div className="nm-body">
                      <div className="nm-team">
                        <Crest id={next.home} size="lg" />
                        {world.clubs[next.home]?.name}
                        <small>força {avgStrength(squadOf(world, career, next.home)).toFixed(1)}</small>
                      </div>
                      <div className="nm-vs">
                        <b>VS</b>
                        {next.home === career.userClubId ? "em casa" : "fora de casa"}
                      </div>
                      <div className="nm-team">
                        <Crest id={next.away} size="lg" />
                        {world.clubs[next.away]?.name}
                        <small>força {avgStrength(squadOf(world, career, next.away)).toFixed(1)}</small>
                      </div>
                    </div>
                    <div className="nm-foot">
                      {next.date === career.date ? (
                        <>
                          <button className="btn-primary" onClick={() => { setPreMatch(next.id); window.scrollTo({ top: 0 }); }}>📋 Preparar o jogo</button>
                          <button className="btn-secondary" onClick={() => quickSim(next, "statistical")} title="Simula direto, com a escalação atual">⚡ Simular direto</button>
                        </>
                      ) : (
                        <>
                          <button className="btn-primary" disabled={busy} onClick={goToNextMatch}>
                            {busy ? "Simulando os outros jogos…" : `⏩ Avançar até o jogo · ${fmtDate(next.date, false)}`}
                          </button>
                          {career.multiplayer?.started &&
                            (readyFixtureId === next.id ? (
                              <button className="btn-secondary" onClick={() => void onReady(next.id, false).then(() => setMsg("Você não está mais pronto para o próximo jogo."))}>
                                ✕ Não estou mais pronto
                              </button>
                            ) : (
                              <button className="btn-secondary" onClick={() => void onReady(next.id).then(() => setMsg("Você está pronto para o próximo jogo."))}>
                                ✓ Estou pronto
                              </button>
                            ))}
                        </>
                      )}
                      {opp(next).coach && <span className="muted small" style={{ alignSelf: "center" }}>Técnico adversário: {opp(next).coach}</span>}
                    </div>
                  </>
                ) : seasonOver ? (
                  <div className="nm-body" style={{ gridTemplateColumns: "1fr" }}>
                    <h3>🏁 Temporada {career.year} encerrada</h3>
                    <div><button className="btn-primary" onClick={newSeason}>Começar a temporada {career.year + 1}</button></div>
                  </div>
                ) : (
                  <div className="nm-body" style={{ gridTemplateColumns: "1fr" }}>
                    <h3>Sem jogos marcados</h3>
                    <p className="muted">As próximas fases dependem de outras competições.</p>
                    <div><button className="btn-primary" disabled={busy} onClick={goToNextMatch}>{busy ? "Simulando…" : "⏩ Avançar"}</button></div>
                  </div>
                )}
              </div>

              <div className="card">
                <div className="card-title">
                  <h3>Últimos resultados</h3>
                  <button className="btn-link small" onClick={() => setTab("calendar")}>ver calendário</button>
                </div>
                {played.length ? (
                  <div className="form-strip">
                    {played.slice(-8).map((f) => {
                      const mine = f.home === career.userClubId;
                      const [g, c] = mine ? [f.s!.h, f.s!.a] : [f.s!.a, f.s!.h];
                      const o = g > c ? "W" : g < c ? "L" : f.s!.ph !== undefined ? ((mine ? f.s!.ph! > f.s!.pa! : f.s!.pa! > f.s!.ph!) ? "W" : "L") : "D";
                      return (
                        <button key={f.id} className={`form-pill ${o}`} onClick={() => openResult(f)} title={`${compName(career, f.comp)} · ${fmtDate(f.date, false)}`}>
                          <span className="res">{{ W: "V", D: "E", L: "D" }[o]}</span>
                          <b>{g}-{c}</b>
                          <span className="muted">{opp(f)?.shortName}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="muted">Nenhum jogo disputado ainda.</p>
                )}
              </div>

              <div className="card">
                <div className="card-title">
                  <h3>Próximos jogos</h3>
                  <button className="btn-link small" onClick={() => setTab("calendar")}>ver todos</button>
                </div>
                <div className="upcoming">
                  {upcoming.slice(0, 6).map((f) => (
                    <div key={f.id} className="up-row">
                      <div className="date"><b>{fmtDate(f.date, false).split(" ").slice(0, 2).join(" ")}</b>{fmtDate(f.date).split(",")[0]}</div>
                      <div className="opp">
                        <Crest id={opp(f).id} size="xs" />
                        <span>{f.home === career.userClubId ? "x" : "@"} {opp(f).name}</span>
                      </div>
                      <span className="comp-badge">{career.comps.find((x) => x.id === f.comp)?.def.short}</span>
                    </div>
                  ))}
                  {!upcoming.length && <p className="muted">Sem jogos marcados por enquanto.</p>}
                </div>
              </div>
            </div>

            <div>
              {focus && (
                <FocusCard career={career} focus={focus} highlightId={career.userClubId} onSeeAll={() => { setCompId(focus.compId); setTab("comps"); }} />
              )}

              <div className="card">
                <div className="card-title">
                  <h3>Elenco</h3>
                  <button className="btn-link small" onClick={() => setTab("squad")}>ver elenco</button>
                </div>
                <div className="alerts">
                  {alerts.length ? (
                    alerts.map((a, i) => (
                      <div key={i} className="alert-row">
                        <span>{a.icon}</span>
                        <span style={{ flex: 1 }}>{a.text}</span>
                        <span className={`tag ${a.tone}`}>{a.tag}</span>
                      </div>
                    ))
                  ) : (
                    <p className="muted">Todos disponíveis e descansados. 💪</p>
                  )}
                </div>
              </div>

              <TransferFeed career={career} singleColumn />

              <div className="card">
                <h3>Notícias</h3>
                <ul className="news">
                  {career.news.slice(0, 20).map((n, i) => (
                    <li key={i}><span className="muted small">{fmtDate(n.date, false)}</span><br />{n.text}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

        </>
      )}

      {tab === "calendar" && (
        <>
          <CalendarView world={world} career={career} onOpenFixture={(f) => f.r && setViewing(f.r)} />
          {viewing && <MatchReport key={`${viewing.seed}-${viewing.home.teamId}`} result={viewing} />}
        </>
      )}

      {tab === "comps" && (
        <>
          <CompetitionPicker career={career} selected={compId} onSelect={setCompId} />
          {career.comps.filter((c) => c.id === compId).map((c) => (
            <CompetitionView key={`${c.id}-${c.year}`} world={world} career={career} comp={c} onOpenFixture={(f) => f.r && setViewing(f.r)} />
          ))}
          {viewing && <MatchReport key={`${viewing.seed}-${viewing.home.teamId}`} result={viewing} />}
        </>
      )}

      {tab === "tactics" && <TacticsBoard career={career} onAction={act} />}

      {tab === "squad" && (
          <SquadTable
            career={career}
            clubId={career.userClubId}
            compShort={shortComp}
            isActiveComp={isActiveComp}
            form={career.form ?? {}}
            base={career.ovrBase ?? {}}
            squad={squad}
            status={status}
            out={out}
            transferControls={{ busy, act }}
            onNumber={(p, n) => void act({ type: "setNumber", playerId: p.id, number: n })}
          />
      )}

      {tab === "others" && (
        <OtherSquads
          career={career}
          transferControls={{ busy, act }}
          compShort={shortComp}
          isActiveComp={isActiveComp}
          onOpenComp={(id) => { setCompId(id); setTab("comps"); }}
        />
      )}

      {tab === "market" && (
        <>
          <TransferInbox career={career} busy={busy} act={act} />
          <Market career={career} onBuy={(offer) => void act({ type: "buy", playerId: offer.player.id, clubId: offer.clubId })} />
        </>
      )}

      {tab === "club" && (
        <div className="two-cols">
          <div className="card">
            <h3>{me.name}</h3>
            <p className="muted">
              {me.stadium ? `Estádio: ${me.stadium} · ` : ""}técnico: você (antes: {me.coach ?? "—"})
            </p>
            <div className="career-summary" aria-label="Resumo da carreira">
              <div><span>Jogos</span><b>{careerRecord.played}</b></div>
              <div><span>Campanha</span><b>{careerRecord.wins}V · {careerRecord.draws}E · {careerRecord.losses}D</b></div>
              <div><span>Gols</span><b>{careerRecord.goalsFor}–{careerRecord.goalsAgainst}</b></div>
              <div><span>Aproveitamento</span><b>{careerRecord.played ? `${Math.round(((careerRecord.wins * 3 + careerRecord.draws) / (careerRecord.played * 3)) * 100)}%` : "—"}</b></div>
            </div>
            <h4>Títulos na carreira</h4>
            {career.trophies.length ? (
              <ul className="news">{career.trophies.map((t, i) => <li key={i}>🏆 {t.comp} {t.year}</li>)}</ul>
            ) : (
              <p className="muted">Nenhum ainda.</p>
            )}
          </div>
          <div className="card">
            <h3>Adversários e técnicos</h3>
            <table className="data">
              <tbody>
                {brazilianLeagueClubs(career.startYear)
                  .filter((id) => id !== career.userClubId)
                  .map((id) => (
                    <tr key={id}>
                      <td>{world.clubs[id].name}</td>
                      <td className="muted">{world.clubs[id].coach ?? "—"}</td>
                      <td>{avgStrength(squadOf(world, career, id)).toFixed(1)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "history" && <CareerHistory career={career} />}
    </div>
  );
}

type Focus = {
  compId: string;
  title: string;
  subtitle: string;
  zone: (pos: number) => string;
  rows?: { r: ReturnType<typeof sortRows>[number]; pos: number }[];
  ties?: NonNullable<CompState["phases"][number]["ties"]>;
};

/** Tabela ou chaveamento de um clube numa competição: a fase mais recente em que ele apareceu. */
function compFocus(comp: CompState, clubId: string): Focus | null {
  const idx = [...comp.phases.keys()].reverse().find((i) => comp.phases[i].clubs.includes(clubId));
  if (idx === undefined) return null;
  const ph = comp.phases[idx];
  const def = comp.def.phases[idx];
  const base = { compId: comp.id, title: comp.def.short, subtitle: def.name, zone: (): string => "" };
  if (ph.table) {
    const sorted = sortRows(ph.table);
    const mine = sorted.findIndex((r) => r.id === clubId) + 1;
    const all = sorted.map((r, i) => ({ r, pos: i + 1 }));
    const national = comp.def.kind === "national-league";
    const adv = def.type === "league" ? def.advance ?? 0 : 0;
    return {
      ...base,
      subtitle: national ? `${def.name} · rodada ${Math.max(0, ...sorted.map((r) => r.p))}` : def.name,
      rows: all.length > 12 ? all.filter(({ pos }) => pos <= 7 || Math.abs(pos - mine) <= 1 || (national && pos > all.length - 2)) : all,
      zone: (pos: number) => (national ? leagueZone(pos, sorted.length) : pos <= adv ? "qualify" : ""),
    };
  }
  if (ph.groups) {
    const g = ph.groups.find((x) => x.clubs.includes(clubId));
    if (!g) return null;
    const adv = def.type === "groups" ? def.advance : 0;
    return {
      ...base,
      subtitle: `${def.name} · grupo ${g.name}`,
      rows: sortRows(g.table).map((r, i) => ({ r, pos: i + 1 })),
      zone: (pos: number) => (pos <= adv ? "qualify" : ""),
    };
  }
  if (ph.ties) {
    // mata-mata: o confronto do clube em foco primeiro, depois os demais da fase
    const ties = [...ph.ties].sort((x, y) => Number(y.a === clubId || y.b === clubId) - Number(x.a === clubId || x.b === clubId));
    return { ...base, ties: ties.slice(0, 8) };
  }
  return null;
}

/** Competição em foco de um clube: a do seu próximo jogo, ou a do último disputado. */
function clubFocus(career: WorldCareer, clubId: string): Focus | null {
  const fixtures = career.fixtures.filter((x) => x.home === clubId || x.away === clubId).sort((a, b) => a.date.localeCompare(b.date));
  const f = fixtures.find((x) => !x.s) ?? [...fixtures].reverse().find((x) => x.s);
  const comp = f && career.comps.find((x) => x.id === f.comp);
  return comp ? compFocus(comp, clubId) : null;
}

function FocusCard({ career, focus, highlightId, onSeeAll }: { career: WorldCareer; focus: Focus; highlightId: string; onSeeAll?: () => void }) {
  return (
    <div className="card mini-table">
      <div className="card-title">
        <div>
          <h3>{focus.title}</h3>
          <span className="muted small">{focus.subtitle}</span>
        </div>
        {onSeeAll && <button className="btn-link small" onClick={onSeeAll}>ver completo</button>}
      </div>
      {focus.rows ? (
        <table className="data">
          <thead><tr><th>#</th><th>Clube</th><th>J</th><th>SG</th><th>P</th></tr></thead>
          <tbody>
            {focus.rows.map(({ r, pos }, i) => (
              <Fragment key={r.id}>
                {i > 0 && pos - focus.rows![i - 1].pos > 1 && (
                  <tr className="gap-row"><td colSpan={5}>⋯</td></tr>
                )}
                <tr className={`${r.id === highlightId ? "mine" : ""} ${focus.zone(pos)}`}>
                  <td>{pos}</td>
                  <td><span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><Crest id={r.id} size="xs" />{WORLD.clubs[r.id]?.name}</span></td>
                  <td>{r.p}</td>
                  <td>{r.gf - r.ga}</td>
                  <td><b>{r.pts}</b></td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="ties">
          {focus.ties!.map((t, i) => {
            const legs = t.fixtures.map((id) => career.fixtures.find((f) => f.id === id)).filter(Boolean) as Fixture[];
            return (
              <div key={i} className={`tie ${t.a === highlightId || t.b === highlightId ? "mine" : ""}`}>
                <div className={`club-cell ${t.winner === t.a ? "win" : ""}`}><Crest id={t.a} size="xs" />{WORLD.clubs[t.a]?.shortName}</div>
                <div className="tie-score">
                  {legs.map((l) => (
                    <span key={l.id} className="small">{l.s ? `${l.s.h}-${l.s.a}` : fmtDate(l.date, false).split(" ").slice(0, 2).join(" ")}</span>
                  ))}
                  {t.pens && <span className="muted small">pên. {t.pens[0]}-{t.pens[1]}</span>}
                </div>
                <div className={`club-cell end ${t.winner === t.b ? "win" : ""}`}>{t.b ? WORLD.clubs[t.b]?.shortName : "folga"}{t.b && <Crest id={t.b} size="xs" />}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SquadTable({
  squad,
  status,
  out,
  transferControls,
  onNumber,
  title = "Elenco",
  compShort,
  isActiveComp,
  form,
  base,
  career,
  clubId,
}: {
  career?: WorldCareer;
  clubId?: string;
  squad: TeamData;
  status: SquadStatus | undefined;
  out: Set<string>;
  transferControls?: TransferControls;
  onNumber?: (p: Player, n: number) => void;
  title?: string;
  compShort: (id: string) => string;
  isActiveComp: (id: string) => boolean;
  form: Record<string, number>;
  base: Record<string, number>;
}) {
  const cond = useCallback((p: Player) => Math.round(status?.condition[p.id] ?? 100), [status]);
  const getters = useMemo(() => ({ condition: cond }), [cond]);
  const { filter, setFilter, list, sortBy } = usePlayerFilter(squad.players, identity, getters, { sort: "position", dir: "asc" });
  const [view, setView] = useState<"squad" | "season">("squad");
  const [seasonOrder, setSeasonOrder] = useState<{ key: "games" | "goals" | "assists" | "rating"; dir: "asc" | "desc" }>({ key: "games", dir: "desc" });
  const [detailId, setDetailId] = useState<string | null>(null);
  const detail = detailId ? squad.players.find((p) => p.id === detailId) : undefined;
  const seasonStats = useCallback(
    (playerId: string): [number, number, number, number] =>
      career?.comps.reduce(
        (total, comp) => {
          const stats = comp.stats[playerId];
          return stats ? [total[0] + stats[0], total[1] + stats[1], total[2] + stats[2], total[3] + stats[3]] : total;
        },
        [0, 0, 0, 0] as [number, number, number, number],
      ) ?? [0, 0, 0, 0],
    [career],
  );
  const seasonList = useMemo(() => {
    if (view !== "season") return list;
    const statIndex = { goals: 0, assists: 1, games: 2, rating: 3 }[seasonOrder.key];
    const sign = seasonOrder.dir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      const sa = seasonStats(a.id);
      const sb = seasonStats(b.id);
      const aValue = seasonOrder.key === "rating" ? sa[3] / Math.max(1, sa[2]) : sa[statIndex];
      const bValue = seasonOrder.key === "rating" ? sb[3] / Math.max(1, sb[2]) : sb[statIndex];
      return (aValue - bValue) * sign || overall(b) - overall(a);
    });
  }, [list, seasonOrder, seasonStats, view]);
  const sortSeasonBy = (key: typeof seasonOrder.key) =>
    setSeasonOrder((current) => ({ key, dir: current.key === key && current.dir === "desc" ? "asc" : "desc" }));
  const situation = (p: Player) =>
    status?.injured[p.id]
      ? `🚑 lesionado (${status.injured[p.id]} jogo(s))`
      : cardsOf(status, p.id).suspended.length
        ? `🟥 suspenso (${cardsOf(status, p.id).suspended.map((x) => compShort(x.comp)).join(", ")})`
        : squad.lineup.includes(p.id)
          ? "Titular"
          : "Reserva";
  return (
    <div className="card">
      <h3>{title}</h3>
      {onNumber && <p className="muted small">Clique no número para trocar. Se outro jogador já usa o número, os dois trocam entre si.</p>}
      <div className="controls squad-table-toolbar">
        <label>
          Posição
          <select value={filter.position} onChange={(e) => setFilter({ ...filter, position: e.target.value })}>
            <option value="">Todas</option>
            <option value="GK">Goleiros</option>
            <option value="DEF">Defensores</option>
            <option value="MID">Meio-campistas</option>
            <option value="ATT">Atacantes</option>
            {Object.entries(POSITION_LABEL).map(([position, label]) => <option key={position} value={position}>{label}</option>)}
          </select>
        </label>
        <div className="segmented squad-view-switch" role="tablist" aria-label="Informações exibidas">
          <button className={view === "squad" ? "active" : ""} onClick={() => setView("squad")} role="tab" aria-selected={view === "squad"}>Elenco</button>
          <button className={view === "season" ? "active" : ""} onClick={() => setView("season")} role="tab" aria-selected={view === "season"}>Temporada</button>
        </div>
      </div>
      <PlayerFilterBar f={filter} set={setFilter} total={squad.players.length} shown={list.length} hidePosition />
      <div className="table-wrap">
        <table className={`data squad-table ${view === "season" ? "squad-table-season" : ""}`}>
          <thead>
            <tr>
              <SortTh label="Nº" k="number" f={filter} sortBy={sortBy} />
              <SortTh label="Jogador" k="name" f={filter} sortBy={sortBy} />
              <SortTh label="Pos" k="position" f={filter} sortBy={sortBy} />
              {view === "squad" ? (
                <>
                  <SortTh label="Idade" k="age" f={filter} sortBy={sortBy} />
                   <SortTh label="OVR" k="overall" f={filter} sortBy={sortBy} />
                   <th title="Variação do overall nesta temporada">Evol.</th>
                   <SortTh label="POT" k="potential" f={filter} sortBy={sortBy} title="Projeção de potencial: estimativa atual e teto possível" />
                  <SortTh label="Condição" k="condition" f={filter} sortBy={sortBy} />
                  <SortTh label="Valor" k="value" f={filter} sortBy={sortBy} />
                </>
              ) : (
                <>
                  <SeasonSortTh label="J" sort="games" order={seasonOrder} onSort={sortSeasonBy} title="Jogos disputados nesta temporada" />
                  <SeasonSortTh label="G" sort="goals" order={seasonOrder} onSort={sortSeasonBy} title="Gols nesta temporada" />
                  <SeasonSortTh label="A" sort="assists" order={seasonOrder} onSort={sortSeasonBy} title="Assistências nesta temporada" />
                  <SeasonSortTh label="Nota" sort="rating" order={seasonOrder} onSort={sortSeasonBy} title="Média das notas nesta temporada" />
                  <th title="Variação do overall nesta temporada">Temp.</th>
                  <th title="Forma recente (média das últimas atuações)">Forma</th>
                </>
              )}
              <th>Situação</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {seasonList.map((p) => (
              <SquadRow
                key={p.id}
                player={p}
                view={view}
                season={seasonStats(p.id)}
                out={out}
                starter={squad.lineup.includes(p.id)}
                onNumber={onNumber}
                showTransfer={Boolean(transferControls)}
                career={career}
                clubId={clubId}
                status={status}
                compShort={compShort}
                isActiveComp={isActiveComp}
                situation={situation(p)}
                condition={cond(p)}
                form={form[p.id]}
                base={base[p.id] ?? overall(p)}
                onDetail={() => setDetailId(p.id)}
              />
            ))}
          </tbody>
        </table>
      </div>
      {detail && career && clubId && (
        <PlayerDetail
          player={detail}
          clubId={clubId}
          career={career}
          status={status}
          onClose={() => setDetailId(null)}
          actions={transferControls && <PlayerTransferActions key={detail.id} career={career} player={detail} clubId={clubId} {...transferControls} />}
        />
      )}
    </div>
  );
}

function SeasonSortTh({
  label,
  sort,
  order,
  onSort,
  title,
}: {
  label: string;
  sort: "games" | "goals" | "assists" | "rating";
  order: { key: "games" | "goals" | "assists" | "rating"; dir: "asc" | "desc" };
  onSort: (key: "games" | "goals" | "assists" | "rating") => void;
  title: string;
}) {
  return <th className="sortable" onClick={() => onSort(sort)} title={title}>{label}{order.key === sort ? (order.dir === "asc" ? " ▲" : " ▼") : ""}</th>;
}

function SquadRow({
  player: p,
  view,
  season,
  out,
  starter,
  onNumber,
  showTransfer,
  career,
  clubId,
  status,
  compShort,
  isActiveComp,
  situation,
  condition,
  form,
  base,
  onDetail,
}: {
  player: Player;
  view: "squad" | "season";
  season: [number, number, number, number];
  out: Set<string>;
  starter: boolean;
  onNumber?: (p: Player, n: number) => void;
  showTransfer?: boolean;
  career?: WorldCareer;
  clubId?: string;
  status?: SquadStatus;
  compShort: (id: string) => string;
  isActiveComp: (id: string) => boolean;
  situation: string;
  condition: number;
  form?: number;
  base: number;
  onDetail: () => void;
}) {
  const [goals, assists, games, ratingTotal] = season;
  const potential = Math.max(p.potential ?? overall(p), overall(p));
  const ceiling = career?.potentialProfiles?.[p.id]?.ceiling;
  return (
    <tr className={out.has(p.id) ? "unavailable" : starter ? "starter" : ""}>
      <td>
        {onNumber ? (
          <input
            key={p.number}
            className="editor-num"
            type="number"
            min={1}
            max={99}
            defaultValue={p.number}
            aria-label={`Número de ${p.name}`}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            onBlur={(e) => {
              const n = Number(e.currentTarget.value);
              if (Number.isInteger(n) && n >= 1 && n <= 99 && n !== p.number) onNumber(p, n);
              else e.currentTarget.value = String(p.number);
            }}
          />
        ) : (
          p.number
        )}
      </td>
      <td>
        {career && clubId ? <button className="player-link" onClick={onDetail}>{p.name}</button> : p.name}
        {cardsOf(status, p.id).yellows.filter((y) => isActiveComp(y.comp)).map((y) => (
          <span key={y.comp} className="muted small" title={compShort(y.comp)}> 🟨{y.n}</span>
        ))}
      </td>
      <td>{POSITION_LABEL[p.position]}</td>
      {view === "squad" ? (
        <>
          <td title={p.birthDate ? `Nascido em ${p.birthDate.split("-").reverse().join("/")}` : undefined}>{p.age}</td>
           <td><span className={ovrClass(overall(p))}>{overall(p)}</span></td>
           <td>{deltaCell(overall(p) - base)}</td>
           <td className="muted" title={ceiling && ceiling > potential ? `Projeção atual ${potential}; teto possível ${ceiling}` : "Projeção atual de potencial"}>{ceiling && ceiling > potential ? `${potential}–${ceiling}` : potential}</td>
          <td>
            <div className="energy wide" title={`${condition}%`}>
              <div style={{ width: `${condition}%`, background: condition > 80 ? "#4ade80" : condition > 65 ? "#facc15" : "#f87171" }} />
            </div>
          </td>
          <td>{playerValue(p).toFixed(1)} mi</td>
        </>
      ) : (
        <>
          <td>{games}</td>
          <td>{goals}</td>
          <td>{assists}</td>
          <td>{games ? (ratingTotal / games).toFixed(2) : "—"}</td>
          <td>{deltaCell(overall(p) - base)}</td>
          <td>{formCell(form)}</td>
        </>
      )}
      <td className="small">{situation}</td>
      <td>{showTransfer && (
        <button className="btn-link" onClick={onDetail}>
          {career?.listings?.[p.id] ? "Listado" : career && isCommitted(career, p.id) ? "Agendado" : career?.notForSale?.includes(p.id) ? "Não vendável" : "Negociar"}
        </button>
      )}</td>
    </tr>
  );
}

const identity = (p: Player) => p;

/** Nome em pt-BR e o código do arquivo em public/flags. */
const COUNTRY_INFO: Record<string, { name: string; flag: string }> = {
  BRA: { name: "Brasil", flag: "br" },
  ENG: { name: "Inglaterra", flag: "gb-eng" },
  ESP: { name: "Espanha", flag: "es" },
  POR: { name: "Portugal", flag: "pt" },
  ARG: { name: "Argentina", flag: "ar" },
  URU: { name: "Uruguai", flag: "uy" },
  PAR: { name: "Paraguai", flag: "py" },
  CHI: { name: "Chile", flag: "cl" },
  COL: { name: "Colômbia", flag: "co" },
  ECU: { name: "Equador", flag: "ec" },
  PER: { name: "Peru", flag: "pe" },
  BOL: { name: "Bolívia", flag: "bo" },
  VEN: { name: "Venezuela", flag: "ve" },
  MEX: { name: "México", flag: "mx" },
  FRA: { name: "França", flag: "fr" },
  KSA: { name: "Arábia Saudita", flag: "sa" },
  RSA: { name: "África do Sul", flag: "za" },
  NZL: { name: "Nova Zelândia", flag: "nz" },
  GER: { name: "Alemanha", flag: "de" },
  ITA: { name: "Itália", flag: "it" },
  NED: { name: "Holanda", flag: "nl" },
  BEL: { name: "Bélgica", flag: "be" },
  NOR: { name: "Noruega", flag: "no" },
  TUR: { name: "Turquia", flag: "tr" },
  UKR: { name: "Ucrânia", flag: "ua" },
  CZE: { name: "Tchéquia", flag: "cz" },
  SVK: { name: "Eslováquia", flag: "sk" },
  GRE: { name: "Grécia", flag: "gr" },
  AUT: { name: "Áustria", flag: "at" },
  AZE: { name: "Azerbaijão", flag: "az" },
};

/** Prioridade dos campeonatos dentro de um país: as ligas e copas nacionais antes dos estaduais. */
const KIND_ORDER: CompKind[] = ["national-league", "national-cup", "continental", "super", "world", "state"];

function OtherSquads({
  career,
  transferControls,
  compShort,
  isActiveComp,
  onOpenComp,
}: {
  career: WorldCareer;
  transferControls: TransferControls;
  compShort: (id: string) => string;
  isActiveComp: (id: string) => boolean;
  onOpenComp: (compId: string) => void;
}) {
  // país -> campeonato -> clubes (um clube aparece em todo campeonato em que joga nesta temporada)
  const groups = useMemo(() => {
    const byCountry = new Map<string, Map<string, { comp: CompState; ids: Set<string> }>>();
    for (const comp of career.comps) {
      for (const phase of comp.phases) {
        for (const id of phase.clubs) {
          if (id === career.userClubId || !WORLD.clubs[id]) continue;
          const country = WORLD.clubs[id].country;
          const comps = byCountry.get(country) ?? new Map();
          byCountry.set(country, comps);
          const entry = comps.get(comp.id) ?? { comp, ids: new Set<string>() };
          entry.ids.add(id);
          comps.set(comp.id, entry);
        }
      }
    }
    return [...byCountry.entries()]
      .map(([country, comps]) => ({
        country,
        clubCount: new Set([...comps.values()].flatMap(({ ids }) => [...ids])).size,
        comps: [...comps.values()]
          .map(({ comp, ids }) => ({
            comp,
            clubs: [...ids].sort((a, b) => (WORLD.clubs[a]?.name ?? a).localeCompare(WORLD.clubs[b]?.name ?? b, "pt-BR")),
          }))
          .sort((a, b) => KIND_ORDER.indexOf(a.comp.def.kind) - KIND_ORDER.indexOf(b.comp.def.kind) || b.clubs.length - a.clubs.length),
      }))
      .sort((a, b) => (a.country === "BRA" ? -1 : b.country === "BRA" ? 1 : (COUNTRY_INFO[a.country]?.name ?? a.country).localeCompare(COUNTRY_INFO[b.country]?.name ?? b.country, "pt-BR")));
  }, [career]);
  const allClubs = useMemo(
    () => groups.flatMap(({ comps }) => comps.flatMap(({ clubs }) => clubs)).filter((id, i, all) => all.indexOf(id) === i),
    [groups],
  );
  const strength = useMemo(
    () => Object.fromEntries(allClubs.map((id) => [id, avgStrength(squadOf(WORLD, career, id))])),
    [allClubs, career],
  );

  const [clubId, setClubId] = useState("");
  const [pickerOpen, setPickerOpen] = useState(true);
  const [search, setSearch] = useState("");
  const [activeCountry, setActiveCountry] = useState(() => groups[0]?.country ?? "");
  const [compByCountry, setCompByCountry] = useState<Record<string, string>>({});
  const query = stripAccents(search.trim());
  const matches = query ? allClubs.filter((id) => stripAccents(WORLD.clubs[id]?.name ?? id).includes(query)) : [];
  const countryGroup = groups.find((g) => g.country === activeCountry) ?? groups[0];
  const currentCompId = countryGroup && (compByCountry[countryGroup.country] ?? countryGroup.comps[0]?.comp.id);
  const currentComp = countryGroup?.comps.find(({ comp }) => comp.id === currentCompId) ?? countryGroup?.comps[0];

  const meta = clubId ? WORLD.clubs[clubId] : undefined;
  const squad = clubId ? squadOf(WORLD, career, clubId) : null;
  const status = career.status[clubId];
  const defaultFocus = clubId ? clubFocus(career, clubId) : null;
  const focusPosition = defaultFocus?.rows?.find(({ r }) => r.id === clubId)?.pos;
  const fixture = clubId ? nextUserFixture(career, clubId) : undefined;
  const fixtureOpp = fixture && WORLD.clubs[fixture.home === clubId ? fixture.away : fixture.home];

  // todas as competições em que o clube selecionado joga nesta temporada, para alternar a tabela/chaveamento em foco
  const [focusCompByClub, setFocusCompByClub] = useState<Record<string, string>>({});
  const clubComps = useMemo(
    () =>
      clubId
        ? career.comps
            .filter((c) => c.phases.some((p) => p.clubs.includes(clubId)))
            .sort((a, b) => KIND_ORDER.indexOf(a.def.kind) - KIND_ORDER.indexOf(b.def.kind))
        : [],
    [career, clubId],
  );
  const focusCompId = clubId ? (focusCompByClub[clubId] ?? defaultFocus?.compId ?? clubComps[0]?.id) : undefined;
  const focusComp = clubComps.find((c) => c.id === focusCompId);
  const focus = focusComp ? compFocus(focusComp, clubId) : defaultFocus;

  const pick = (id: string) => {
    setClubId(id);
    setPickerOpen(false);
  };
  const clubCard = (id: string) => (
    <button key={id} className={`club-card ${clubId === id ? "active" : ""}`} onClick={() => pick(id)} style={{ borderTopColor: WORLD.clubs[id].colors.primary }}>
      <div className="club-top">
        <Crest id={id} size="small" />
        <b>{WORLD.clubs[id].name}</b>
        <span className="force"><span className={ovrClass(Math.round(strength[id]))}>{strength[id].toFixed(1)}</span></span>
      </div>
      <span className="muted small">Técnico: {WORLD.clubs[id].coach ?? "—"}</span>
    </button>
  );

  return (
    <>
      <details className="card" open={pickerOpen} onToggle={(e) => setPickerOpen(e.currentTarget.open)}>
        <summary>
          🔎 Escolher clube{meta && <span className="muted small"> · selecionado: {meta.name}</span>}
        </summary>
        <input className="pf-search" placeholder="🔍 Buscar clube pelo nome" value={search} onChange={(e) => setSearch(e.target.value)} style={{ margin: "12px 0" }} />
        {query ? (
          matches.length > 0 ? (
            <div className="club-grid">{matches.map(clubCard)}</div>
          ) : (
            <p className="muted small">Nenhum clube encontrado para &quot;{search}&quot;.</p>
          )
        ) : (
          <>
            <div className="chips" style={{ margin: "12px 0" }}>
              {groups.map(({ country, clubCount }) => (
                <button key={country} className={`chip ${activeCountry === country ? "active" : ""}`} onClick={() => setActiveCountry(country)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="country-flag" src={`/flags/${COUNTRY_INFO[country]?.flag ?? country.toLowerCase()}.png`} alt="" />
                  {COUNTRY_INFO[country]?.name ?? country} <span className="muted small">({clubCount})</span>
                </button>
              ))}
            </div>
            {currentComp && (
              <>
                {countryGroup!.comps.length > 1 ? (
                  <div className="chips" style={{ margin: "10px 0" }}>
                    {countryGroup!.comps.map(({ comp }) => (
                      <button
                        key={comp.id}
                        className={`chip ${comp.id === currentCompId ? "active" : ""}`}
                        onClick={() => setCompByCountry((s) => ({ ...s, [countryGroup!.country]: comp.id }))}
                      >
                        <CompetitionLogo id={comp.id} name={comp.def.short} /> {comp.def.short}
                      </button>
                    ))}
                  </div>
                ) : (
                  <h5 style={{ margin: "10px 0 8px", display: "flex", alignItems: "center", gap: 8 }}>
                    <CompetitionLogo id={currentComp.comp.id} name={currentComp.comp.def.short} size="lg" /> {currentComp.comp.def.short}
                  </h5>
                )}
                <div className="club-grid">{currentComp.clubs.map(clubCard)}</div>
              </>
            )}
          </>
        )}
      </details>
      {squad && meta && (
        <>
          <div className="card career-hero" style={{ ["--club" as string]: meta.colors.primary, marginBottom: 16 }}>
            <Crest id={clubId} size="lg" />
            <div className="hero-info">
              <h2>{meta.name}</h2>
              <span className="muted">técnico: {meta.coach ?? "—"}{meta.stadium ? ` · ${meta.stadium}` : ""}</span>
              <div className="hero-stats">
                <div className="hero-stat"><span>Força do elenco</span><b>{avgStrength(squad).toFixed(1)}</b></div>
                {defaultFocus && focusPosition && <div className="hero-stat"><span>{defaultFocus.title}</span><b>{focusPosition}º lugar</b></div>}
                {fixture && fixtureOpp && (
                  <div className="hero-stat">
                    <span>Próximo jogo</span>
                    <b>{fixture.home === clubId ? "x" : "@"} {fixtureOpp.shortName} · {fmtDate(fixture.date, false)}</b>
                  </div>
                )}
              </div>
            </div>
          </div>
          {clubComps.length > 1 && (
            <div className="chips" style={{ margin: "0 0 10px" }}>
              {clubComps.map((c) => (
                <button
                  key={c.id}
                  className={`chip ${c.id === focusCompId ? "active" : ""}`}
                  onClick={() => setFocusCompByClub((s) => ({ ...s, [clubId]: c.id }))}
                >
                  <CompetitionLogo id={c.id} name={c.def.short} /> {c.def.short}
                </button>
              ))}
            </div>
          )}
          {focus && <FocusCard career={career} focus={focus} highlightId={clubId} onSeeAll={() => onOpenComp(focus.compId)} />}
          <SquadTable
            career={career}
            clubId={clubId}
            key={clubId}
            transferControls={career.humanClubIds?.includes(clubId) ? transferControls : undefined}
            title={`Elenco · ${squad.name}`}
            squad={squad}
            status={status}
            out={unavailable(status)}
            compShort={compShort}
            isActiveComp={isActiveComp}
            form={career.form ?? {}}
            base={career.ovrBase ?? {}}
          />
        </>
      )}
    </>
  );
}

function deltaCell(d: number) {
  if (!d) return <span className="muted">—</span>;
  return <span style={{ color: d > 0 ? "#34d399" : "#f87171", fontWeight: 700 }}>{d > 0 ? `▲ +${d}` : `▼ ${d}`}</span>;
}

function formCell(f: number | undefined) {
  if (f === undefined) return <span className="muted">—</span>;
  if (f >= 0.8) return <span title={`Ótima fase (${f.toFixed(1)})`} style={{ color: "#34d399" }}>⬆</span>;
  if (f >= 0.25) return <span title={`Boa fase (${f.toFixed(1)})`} style={{ color: "#a3e635" }}>↗</span>;
  if (f <= -0.8) return <span title={`Má fase (${f.toFixed(1)})`} style={{ color: "#f87171" }}>⬇</span>;
  if (f <= -0.25) return <span title={`Em baixa (${f.toFixed(1)})`} style={{ color: "#fbbf24" }}>↘</span>;
  return <span title="Regular" className="muted">→</span>;
}
const offerPlayer = (o: Offer) => o.player;

type Scope = "all" | "serie-a" | "brasil" | "exterior" | string;

const PRESETS: { id: string; label: string; apply: Partial<PlayerFilterState> }[] = [
  { id: "young", label: "🌱 Jovens promessas", apply: { ageMax: "21", potMin: "78", sort: "potential", dir: "desc" } },
  { id: "ready", label: "⭐ Prontos para jogar", apply: { ovrMin: "75", sort: "overall", dir: "desc" } },
  { id: "bargain", label: "💸 Custo-benefício", apply: { ovrMin: "70", sort: "bargain", dir: "desc" } },
  { id: "vets", label: "🧓 Veteranos baratos", apply: { ageMin: "31", ovrMin: "72", sort: "price", dir: "asc" } },
];

function TransferFeed({ career, compact = false, singleColumn = false }: { career: WorldCareer; compact?: boolean; singleColumn?: boolean }) {
  const transfers = career.transfers ?? [];
  const recent = transfers.slice(0, compact ? 4 : 5);
  const expensive = [...transfers].sort((a, b) => b.price - a.price).slice(0, compact ? 4 : 5);
  const line = (t: (typeof transfers)[number]) => (
    <div key={`${t.date}-${t.playerId}-${t.to}`} className="transfer-row">
      <Crest id={t.from} size="xs" />
      <span className="transfer-player"><b>{t.playerName}</b><small>{POSITION_LABEL[t.position]}</small></span>
      <span className="muted">→</span>
      <Crest id={t.to} size="xs" />
      <span className="transfer-club">{WORLD.clubs[t.to]?.shortName ?? t.to}</span>
      <span className="transfer-price" title={t.exchange?.join(", ")}>{t.price.toFixed(1)} mi{t.exchange?.length ? ` + ${t.exchange.length} na troca` : ""}</span>
    </div>
  );
  return (
    <div className={compact ? "" : "card"}>
      {!compact && <h3>Transferências</h3>}
      {!transfers.length ? (
        <p className="muted">Nenhuma transferência registrada nesta temporada ainda.</p>
      ) : (
        <div className={`transfer-feed${singleColumn ? " transfer-feed-single-column" : ""}`}>
          <div>
            <h4>Mais recentes</h4>
            {recent.map(line)}
          </div>
          <div>
            <h4>Mais caras</h4>
            {expensive.map(line)}
          </div>
        </div>
      )}
    </div>
  );
}

function Market({ career, onBuy }: { career: WorldCareer; onBuy: (offer: Offer) => void }) {
  const [onlyAffordable, setOnlyAffordable] = useState(true);
  const [scope, setScope] = useState<Scope>("all");
  const [preset, setPreset] = useState("");
  const [limit, setLimit] = useState(100);
  const [detail, setDetail] = useState<Offer | null>(null);
  const windowOpen = isTransferWindowOpen(career.date);
  const availableBudget = Math.round((career.budget - reservedBudget(career)) * 10) / 10;
  const serieA = useMemo(() => new Set(serieAClubs(career.startYear)), [career.startYear]);
  const all = useMemo(() => {
    const list = marketList(WORLD, career, { maxPrice: onlyAffordable ? availableBudget : undefined });
    return list.filter((o) => {
      const meta = WORLD.clubs[o.clubId];
      if (scope === "all") return true;
      if (scope === "serie-a") return serieA.has(o.clubId);
      if (scope === "brasil") return meta?.country === "BRA";
      if (scope === "exterior") return meta?.country !== "BRA";
      return o.clubId === scope;
    });
  }, [career, availableBudget, onlyAffordable, scope, serieA]);
  const getters = useMemo(() => ({ price: (o: Offer) => o.price }), []);
  const { filter, setFilter, list, sortBy } = usePlayerFilter(all, offerPlayer, getters);
  const clubs = useMemo(
    () => [...new Set(Object.keys(career.squads))].filter((id) => id !== career.userClubId && WORLD.clubs[id]).sort((a, b) => WORLD.clubs[a].name.localeCompare(WORLD.clubs[b].name)),
    [career.squads, career.userClubId],
  );
  const applyPreset = (id: string) => {
    if (preset === id) {
      setPreset("");
      setFilter({ ...EMPTY_FILTER });
      return;
    }
    setPreset(id);
    setFilter({ ...EMPTY_FILTER, ...PRESETS.find((x) => x.id === id)!.apply });
  };
  const doBuy = (o: Offer) => {
    if (confirm(`Contratar ${o.player.name} (${WORLD.clubs[o.clubId]?.name}) por ${o.price.toFixed(1)} mi?`)) {
      onBuy(o);
      setDetail(null);
    }
  };

  return (
    <div className="card">
      <div className="card-title nowrap">
        <h3>Mercado de transferências</h3>
        <span className={`tag ${windowOpen ? "green" : ""}`}>Janela de transferências {windowOpen ? "aberta" : "fechada"}</span>
        <span className="tag gold">Orçamento disponível: {availableBudget.toFixed(1)} mi</span>
      </div>
      <div className="chips">
        {PRESETS.map((p) => (
          <button key={p.id} className={`chip ${preset === p.id ? "active" : ""}`} onClick={() => applyPreset(p.id)}>{p.label}</button>
        ))}
      </div>
      <div className="market-transfers">
        <TransferFeed career={career} compact />
      </div>
      <PlayerFilterBar
        f={filter}
        set={(f) => { setPreset(""); setFilter(f); }}
        total={all.length}
        shown={list.length}
        valueLabel="Preço (mi)"
        showPotential
        extra={
          <>
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="all">Todos os clubes</option>
              <option value="serie-a">Série A</option>
              <option value="brasil">Clubes brasileiros</option>
              <option value="exterior">Clubes do exterior</option>
              <optgroup label="Clube específico">
                {clubs.map((id) => <option key={id} value={id}>{WORLD.clubs[id].name}</option>)}
              </optgroup>
            </select>
            <label className="small">
              <input type="checkbox" checked={onlyAffordable} onChange={(e) => setOnlyAffordable(e.target.checked)} /> só o que cabe no orçamento
            </label>
          </>
        }
      />
      <div className="table-wrap">
        <table className="data market-table">
          <thead>
            <tr>
              <SortTh label="Jogador" k="name" f={filter} sortBy={sortBy} />
              <SortTh label="Pos" k="position" f={filter} sortBy={sortBy} />
              <SortTh label="Idade" k="age" f={filter} sortBy={sortBy} />
              <SortTh label="OVR" k="overall" f={filter} sortBy={sortBy} />
              <SortTh label="POT" k="potential" f={filter} sortBy={sortBy} />
              <th>Clube</th>
              <SortTh label="Preço" k="price" f={filter} sortBy={sortBy} />
              <SortTh label="Custo-benefício" k="bargain" f={filter} sortBy={sortBy} title="Overall por milhão" />
              <th />
            </tr>
          </thead>
          <tbody>
            {list.slice(0, limit).map((o) => {
              const ovr = overall(o.player);
              const pot = Math.max(ovr, o.player.potential ?? ovr);
              const bargain = (ovr - 60) / Math.max(0.3, o.price);
              return (
                <tr key={o.player.id}>
                  <td>
                    <button className="player-link" onClick={() => setDetail(o)}>{o.player.name}</button> <span className="muted small">nº {o.player.number}</span>
                  </td>
                  <td>{POSITION_LABEL[o.player.position]}</td>
                  <td>{o.player.age}</td>
                  <td><span className={ovrClass(ovr)}>{ovr}</span></td>
                  <td className={pot > ovr ? "" : "muted"}>{pot}{pot - ovr >= 5 && <span className="tag green" style={{ marginLeft: 6 }}>+{pot - ovr}</span>}</td>
                  <td><span className="club-cell"><Crest id={o.clubId} size="xs" />{WORLD.clubs[o.clubId]?.name}</span></td>
                  <td><b>{o.price.toFixed(1)} mi</b></td>
                  <td>{"●".repeat(Math.max(1, Math.min(5, Math.round(bargain / 2))))}</td>
                  <td><button className="btn-secondary" disabled={!windowOpen || o.price > career.budget} title={windowOpen ? undefined : "Janela de transferências fechada"} onClick={() => doBuy(o)}>Contratar</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {list.length > limit && <button className="btn-secondary" onClick={() => setLimit((l) => l + 100)}>Mostrar mais ({list.length - limit} restantes)</button>}
      {detail && (
        <PlayerDetail
          player={detail.player}
          clubId={detail.clubId}
          career={career}
          onClose={() => setDetail(null)}
          actions={
            <button className="btn-primary" disabled={!windowOpen || detail.price > availableBudget} onClick={() => doBuy(detail)}>
              {windowOpen ? `Contratar por ${detail.price.toFixed(1)} mi` : "Janela fechada"}
            </button>
          }
        />
      )}
    </div>
  );
}

const COMP_GROUPS: [string, string, string[]][] = [
  ["national", "Nacionais", ["national-league", "national-cup", "super"]],
  ["continental", "🌎 Continentais", ["continental"]],
  ["world", "🌍 Mundial", ["world"]],
  ["state", "📍 Estaduais", ["state"]],
];

/** Situação do clube do usuário numa competição. */
function userCompStatus(career: WorldCareer, comp: WorldCareer["comps"][number]): { mine: boolean; text: string } {
  const me = career.userClubId;
  if (comp.champion === me) return { mine: true, text: "🏆 Campeão" };
  const inDefs = JSON.stringify(comp.def.phases).includes(`"${me}"`);
  const entered = comp.phases.some((p) => p.clubs.includes(me));
  if (!inDefs && !entered) return { mine: false, text: comp.champion ? `Campeão: ${WORLD.clubs[comp.champion]?.name ?? comp.champion}` : comp.phases[comp.phase]?.started ? comp.def.phases[comp.phase].name : "Não começou" };
  const idx = [...comp.phases.keys()].reverse().find((i) => comp.phases[i].clubs.includes(me));
  if (idx === undefined) return { mine: true, text: "Aguardando estreia" };
  const ph = comp.phases[idx];
  const name = comp.def.phases[idx].name;
  if (ph.table) {
    const pos = sortRows(ph.table).findIndex((r) => r.id === me) + 1;
    return { mine: true, text: `${name} · ${pos}º lugar` };
  }
  if (ph.groups) {
    const g = ph.groups.find((x) => x.clubs.includes(me))!;
    const pos = sortRows(g.table).findIndex((r) => r.id === me) + 1;
    const out = ph.done && pos > (comp.def.phases[idx].type === "groups" ? (comp.def.phases[idx] as { advance: number }).advance : 0) && !comp.phases[idx + 1]?.clubs.includes(me);
    return { mine: true, text: out ? `Eliminado no grupo ${g.name}` : `Grupo ${g.name} · ${pos}º lugar` };
  }
  const tie = ph.ties?.find((t) => t.a === me || t.b === me);
  if (tie?.winner && tie.winner !== me) return { mine: true, text: `Eliminado · ${name}` };
  return { mine: true, text: tie?.winner === me && ph.done ? `Classificado · ${name}` : name };
}

function CompetitionPicker({ career, selected, onSelect }: { career: WorldCareer; selected: string; onSelect: (id: string) => void }) {
  const [showAll, setShowAll] = useState(false);
  const myCountry = COUNTRY_INFO[WORLD.clubs[career.userClubId]?.country ?? ""];
  return (
    <div className="card comp-bar">
      {COMP_GROUPS.map(([key, label, kinds]) => {
        const comps = career.comps
          .filter((c) => kinds.includes(c.def.kind))
          .map((c) => ({ c, st: userCompStatus(career, c) }))
          .filter(({ st }) => showAll || st.mine)
          .sort((a, b) => Number(b.st.mine) - Number(a.st.mine));
        if (!comps.length) return null;
        return (
          <div key={key} className="comp-row">
            <span className="comp-row-label">
              {/* bandeira do país do clube da carreira, não emoji fixo (quebra em fontes sem flags compostas) */}
              {key === "national" && myCountry && <img className="country-flag" src={`/flags/${myCountry.flag}.png`} alt="" />}
              <span>{label}</span>
            </span>
            {comps.map(({ c, st }) => (
              <button
                key={c.id}
                className={`comp-pill ${st.mine ? "mine" : ""} ${selected === c.id ? "active" : ""} ${c.done ? "done" : ""}`}
                onClick={() => onSelect(c.id)}
                title={st.text}
              >
                <b>{c.def.short}</b>
                <span>{st.text}</span>
              </button>
            ))}
          </div>
        );
      })}
      <button className="btn-link small comp-toggle" onClick={() => setShowAll(!showAll)}>
        {showAll ? "mostrar só as minhas" : "ver também as outras competições"}
      </button>
    </div>
  );
}

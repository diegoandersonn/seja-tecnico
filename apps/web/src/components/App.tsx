"use client";

import { useEffect, useState } from "react";
import { autoLineup, isValidLineup, type MatchSetup, type SimulationMode, type TeamData } from "@seja/engine";
import { REMOVED_TEAM_IDS } from "@/data/teams";
import { WORLD, serieAClubs } from "@seja/data";
import TeamsPanel from "./TeamsPanel";
import TacticsLab from "./TacticsLab";
import Friendly, { type FriendlyOptions } from "./Friendly";
import CareerHome from "./career/CareerHome";
import { authClient } from "@/lib/auth-client";
import { CareerApiError, careerApi, type CareerAction, type CareerListItem, type ServerCareer } from "@/lib/career-api";
import MultiplayerLobby from "./career/MultiplayerLobby";
import MultiplayerPanel, { MULTIPLAYER_REFRESH_EVENT } from "./career/MultiplayerPanel";
import CareerCard from "./career/CareerCard";
import ThemeToggle from "./ThemeToggle";

const toSetup = (t: TeamData): MatchSetup => ({ team: t, tactics: { ...t.tactics }, lineup: [...t.lineup] });
const KEY = "football-sim:v2:";

function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(KEY + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Estado salvo automaticamente no navegador. */
function usePersisted<T>(key: string, init: () => T): [T, (v: T | ((old: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => load<T>(key) ?? init());
  useEffect(() => {
    try {
      localStorage.setItem(KEY + key, JSON.stringify(value));
    } catch {
      // armazenamento cheio ou indisponível: segue sem salvar
    }
  }, [key, value]);
  return [value, setValue];
}

/** Remove dos dados salvos os times fictícios que deixaram de existir. */
function purgeRemovedTeams() {
  try {
    const removed = new Set(REMOVED_TEAM_IDS);
    const setups = load<MatchSetup[]>("setups");
    if (setups?.some((s) => removed.has(s.team.id))) {
      localStorage.setItem(KEY + "setups", JSON.stringify(setups.filter((s) => !removed.has(s.team.id))));
    }
    // competições com times removidos não podem continuar
    for (const key of ["league", "cup", "career"]) {
      const raw = localStorage.getItem(KEY + key);
      if (raw && REMOVED_TEAM_IDS.some((id) => raw.includes(`"${id}"`))) localStorage.removeItem(KEY + key);
    }
    for (const key of ["home", "away"]) {
      const id = load<string>(key);
      if (id && removed.has(id)) localStorage.removeItem(KEY + key);
    }
  } catch {
    // sem acesso ao armazenamento: nada a limpar
  }
}

if (typeof window !== "undefined") purgeRemovedTeams();

/** Times editados ou importados pelo usuário (os clubes reais vêm do mundo da carreira). */
function initialSetups(): MatchSetup[] {
  return [];
}

type Tab = "career" | "match" | "teams" | "lab";

const TAB_ROUTES: Record<Tab, string> = {
  career: "/carreiras",
  match: "/amistoso",
  teams: "/times",
  lab: "/laboratorio",
};

/** Cada aba da sidebar tem sua própria rota; subrotas de carreira (/carreiras/...) também contam como a aba "career". */
function tabFromPath(path: string): Tab | null {
  if (path.startsWith("/carreiras")) return "career";
  if (path.startsWith("/amistoso")) return "match";
  if (path.startsWith("/times")) return "teams";
  if (path.startsWith("/laboratorio")) return "lab";
  return null;
}

export default function App() {
  const pathname = typeof window === "undefined" ? "/" : window.location.pathname;
  const inviteRoute = pathname.match(/^\/convites\/([^/]+)$/)?.[1];
  // "nova" é a tela de criação (escolha de ano/clube), não um id de carreira
  const routeNewCareer = pathname === "/carreiras/nova";
  const careerRoute = routeNewCareer ? null : pathname.match(/^\/carreiras\/([^/]+)(?:\/(lobby))?$/);
  const routeCareerId = careerRoute?.[1];
  const routeLobby = careerRoute?.[2] === "lobby";
  const [tab, setTab] = usePersisted<Tab>("tab3", () => tabFromPath(pathname) ?? "career");
  // a URL manda na aba exibida; sincroniza também com voltar/avançar do navegador
  useEffect(() => {
    const syncTab = () => {
      const next = tabFromPath(window.location.pathname);
      if (next) setTab(next);
    };
    syncTab();
    window.addEventListener("popstate", syncTab);
    return () => window.removeEventListener("popstate", syncTab);
  }, [setTab]);
  const [mode, setMode] = usePersisted<SimulationMode>("mode", () => "detailed");
  const [setups, setSetups] = usePersisted<MatchSetup[]>("setups", initialSetups);
  const [career, setCareer] = useState<ServerCareer | null>(null);
  const [careers, setCareers] = useState<CareerListItem[]>([]);
  const [showCareerPicker, setShowCareerPicker] = useState(!routeNewCareer);
  const [creationMode, setCreationMode] = useState<"solo" | "multiplayer" | null>(routeNewCareer ? "solo" : null);
  const [careerError, setCareerError] = useState("");
  /** Partida para a qual este técnico marcou "pronto" (multiplayer). */
  const [readyFixtureId, setReadyFixtureId] = useState<string | null>(null);
  const multiplayerStarted = !!career?.state.multiplayer?.started;
  useEffect(() => {
    if (!career?.id || !multiplayerStarted) return;
    careerApi
      .multiplayer(career.id)
      .then((info) => setReadyFixtureId(info.members.find((member) => member.clubId === info.clubId)?.readyFixtureId ?? null))
      .catch(() => setReadyFixtureId(null));
  }, [career?.id, multiplayerStarted]);
  // o "pronto" deixa de valer assim que a partida é jogada
  const myReadyFixtureId = career?.state.fixtures.some((fixture) => fixture.id === readyFixtureId && !fixture.s) ? readyFixtureId : null;
  const { data: session, isPending: loadingSession } = authClient.useSession();
  const [homeId, setHomeId] = usePersisted("home", () => serieAClubs(2026)[0]);
  const [awayId, setAwayId] = usePersisted("away", () => serieAClubs(2026)[1]);
  const [opts, setOpts] = usePersisted<FriendlyOptions>(
    "matchOptions",
    () => ({ weather: "clear", heavyPitch: false, referee: "Anderson Daronco", strictness: 3, knockout: false, control: "none", homeAdvantage: true }),
  );

  // amistosos: clubes reais (Série A 2026 e 2027) + elencos históricos
  const worldSetups: MatchSetup[] = [...new Set([...serieAClubs(2026), ...serieAClubs(2027)])]
    .map((id) => WORLD.squads[id])
    .filter(Boolean)
    .map(toSetup);
  const allSetups = [...worldSetups.filter((w) => !setups.some((s) => s.team.id === w.team.id)), ...setups];
  const home = allSetups.find((s) => s.team.id === homeId) ?? allSetups[0];
  const away = allSetups.find((s) => s.team.id === awayId) ?? allSetups[1];
  const update = (s: MatchSetup) => setSetups([...setups.filter((x) => x.team.id !== s.team.id), s]);

  const importTeams = (teams: TeamData[]) => {
    const ids = new Set(teams.map((t) => t.id));
    setSetups([...allSetups.filter((s) => !ids.has(s.team.id)), ...teams.map(toSetup)]);
  };

  const updateTeam = (team: TeamData) =>
    setSetups(
      allSetups.map((s) => {
        if (s.team.id !== team.id) return s;
        const lineup = isValidLineup(team, s.tactics, s.lineup) ? s.lineup : autoLineup(team, s.tactics.formation);
        return { ...s, team, lineup };
      }),
    );

  useEffect(() => {
    if (!session?.user) {
      setCareer(null);
      setCareers([]);
      return;
    }
    const savedId = routeCareerId ?? load<string>("careerId");
    careerApi
      .list()
      .then(async ({ careers }) => {
        setCareers(careers);
        // A lista de carreiras e a tela de nova carreira são rotas explícitas: não redirecionar de volta.
        if (pathname === "/carreiras" || routeNewCareer) {
          setShowCareerPicker(pathname === "/carreiras");
          return;
        }
        const visible = careers.filter((item) => item.visible);
        const careerId = savedId && careers.some((item) => item.id === savedId) ? savedId : routeCareerId ? undefined : visible.length === 1 ? visible[0].id : undefined;
        if (careerId) {
          if (!routeCareerId) {
            window.location.replace(`/carreiras/${careerId}`);
            return;
          }
          setCareer(await careerApi.get(careerId));
          setShowCareerPicker(false);
        } else {
          setShowCareerPicker(true);
        }
      })
      .catch((error: unknown) => setCareerError(error instanceof Error ? error.message : "Não foi possível carregar a carreira"));
  }, [session?.user, routeCareerId]);

  // O administrador avança o calendário; os outros técnicos recebem a mudança
  // sem precisar atualizar manualmente o navegador.
  useEffect(() => {
    if (!career?.id || !career.state.multiplayer?.started) return;
    const refresh = () => careerApi.changes(career.id, career.version).then((next) => {
      if (next) setCareer((current) => current?.id === next.id && current.version < next.version ? next : current);
    }).catch(() => undefined);
    const timer = window.setInterval(refresh, 3_000);
    return () => window.clearInterval(timer);
  }, [career?.id, career?.version, career?.state.multiplayer?.started]);

  const createCareer = async (year: 2026 | 2027, clubId: string, mode = creationMode) => {
    const multiplayer = mode === "multiplayer";
    const next = await careerApi.create(year, clubId || undefined, multiplayer);
    localStorage.setItem(KEY + "careerId", next.id);
    setCareer(next);
    setCareers((items) => [{ id: next.id, clubId: next.clubId, year: next.state.year, date: next.state.date, updatedAt: new Date().toISOString(), role: "owner", visible: !multiplayer }, ...items]);
    setCreationMode(null);
    setShowCareerPicker(false);
    window.location.assign(multiplayer ? `/carreiras/${next.id}/lobby` : `/carreiras/${next.id}`);
  };
  const action = async (input: CareerAction) => {
    if (!career) throw new Error("Carreira não carregada");
    try {
      const result = await careerApi.action(career, input);
      setCareer((current) => current?.id === career.id && current.version < result.version
        ? { ...current, state: result.state, version: result.version }
        : current);
      return result;
    } catch (error) {
      if (error instanceof CareerApiError && error.status === 409) {
        const next = await careerApi.get(career.id);
        setCareer((current) => current?.id === next.id && current.version < next.version ? next : current);
      }
      throw error;
    }
  };
  const deleteCareerById = async (id: string) => {
    await careerApi.remove(id);
    if (load<string>("careerId") === id) localStorage.removeItem(KEY + "careerId");
    setCareers((items) => items.filter((item) => item.id !== id));
    if (career?.id === id) {
      setCareer(null);
      setShowCareerPicker(true);
      window.location.assign("/carreiras");
    }
  };
  const readyForFixture = async (fixtureId: string, ready = true) => {
    if (!career) throw new Error("Carreira não carregada");
    await careerApi.setReady(career.id, fixtureId, ready);
    setReadyFixtureId(ready ? fixtureId : null);
    window.dispatchEvent(new Event(MULTIPLAYER_REFRESH_EVENT));
  };
  const startLive = async (fixtureId: string) => {
    if (!career) throw new Error("Carreira não carregada");
    return careerApi.startLive(career.id, fixtureId);
  };
  const signOut = async () => {
    await authClient.signOut();
    localStorage.removeItem(KEY + "careerId");
    setCareer(null);
    setShowCareerPicker(true);
  };

  // troca de aba atualiza a URL (sem recarregar a página) para cada aba ter sua própria rota
  const navigateTab = (next: Tab) => {
    if (next === tab) return;
    const path = next === "career" && career ? `/carreiras/${career.id}` : TAB_ROUTES[next];
    window.history.pushState({}, "", path);
    setTab(next);
  };

  const TABS: [Tab, string][] = [
    ["career", "Carreira"],
    ["match", "Amistoso"],
    ["teams", "Times"],
    ["lab", "Laboratório"],
  ];

  const ICONS: Record<Tab, string> = { career: "🏆", match: "⚽", teams: "👕", lab: "🧪" };
  const TITLES: Record<Tab, [string, string]> = {
    career: ["Modo carreira", "Comande um clube da Série A em todas as competições da temporada"],
    match: ["Amistoso", "Escolha dois clubes, prepare escalação e tática e jogue uma partida avulsa"],
    teams: ["Times", "Edite elencos, importe e exporte times em JSON"],
    lab: ["Laboratório de táticas", "Compare formações e estilos em centenas de jogos"],
  };

  if (loadingSession) return <AuthShell><p className="muted">Carregando conta…</p></AuthShell>;
  if (!session?.user) return <AuthScreen />;
  if (inviteRoute) {
    return <InviteJoin token={inviteRoute} onJoined={(next) => {
      localStorage.setItem(KEY + "careerId", next.id);
      window.location.assign(`/carreiras/${next.id}/lobby`);
    }} />;
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">⚽</div>
          <div>
            <b>Simulador</b>
            <span>Futebol brasileiro</span>
          </div>
        </div>
        {TABS.map(([k, v]) => (
          <button key={k} className={`nav-item ${tab === k ? "active" : ""}`} onClick={() => navigateTab(k)}>
            <span className="ico">{ICONS[k]}</span>
            {v}
          </button>
        ))}
        {career?.state.multiplayer?.started && <MultiplayerPanel careerId={career.id} owner={career.role === "owner"} />}
        <div className="sidebar-foot">
          <ThemeToggle />
          <div className="account-menu">
            <span title={session.user.email}>{session.user.name || session.user.email}</span>
            <button className="btn-link small" onClick={() => void signOut()}>Sair</button>
          </div>
        </div>
      </aside>

      <main className="main">
        <div className="container">
      {tab !== "career" && (
        <div className="page-head">
          <div>
            <h1>{TITLES[tab][0]}</h1>
            <p>{TITLES[tab][1]}</p>
          </div>
        </div>
      )}

      {tab === "match" && home && away && (
        <Friendly setups={allSetups} home={home} away={away} onHome={setHomeId} onAway={setAwayId} onUpdate={update} opts={opts} onOpts={setOpts} mode={mode} onMode={setMode} />
      )}

       {tab === "career" && (
          <>
            {careerError && <p className="error">{careerError}</p>}
            {routeCareerId && !career ? (
              <p className="muted">Carregando carreira…</p>
            ) : showCareerPicker ? (
              <CareerPicker
                careers={careers}
                onOpen={(id) => window.location.assign(`/carreiras/${id}`)}
                onDelete={(id) => void deleteCareerById(id)}
                onCreate={(mode) => {
                  if (mode === "multiplayer") {
                    setCreationMode(mode);
                    void createCareer(2026, "", mode);
                    return;
                  }
                  // rota própria: um alt-tab ou reload durante a escolha do clube não volta para a lista
                  window.location.assign("/carreiras/nova");
                }}
              />
            ) : career?.state.multiplayer && (!career.state.multiplayer.started || routeLobby) ? (
              <MultiplayerLobby careerId={career.id} onStarted={() => window.location.assign(`/carreiras/${career.id}`)} />
            ) : (
              <CareerHome
                career={career?.state ?? null}
                onCreate={createCareer}
                onAction={action}
                onReady={readyForFixture}
                readyFixtureId={myReadyFixtureId}
                onStartLive={startLive}
                creationMode={creationMode ?? "solo"}
                onBack={() => window.location.assign("/carreiras")}
              />
            )}
          </>
        )}
      {tab === "teams" && (
        <TeamsPanel
          setups={allSetups}
          onImport={importTeams}
          onUpdateTeam={updateTeam}
          onRemove={(id) => setSetups(allSetups.length > 2 ? allSetups.filter((s) => s.team.id !== id) : allSetups)}
          onReset={() => setSetups(initialSetups())}
        />
      )}
      {tab === "lab" && <TacticsLab setups={allSetups} mode={mode} />}
        </div>
      </main>
    </div>
  );
}

const CAREERS_PAGE_SIZE = 2;

function CareerPicker({
  careers,
  onOpen,
  onCreate,
  onDelete,
}: {
  careers: CareerListItem[];
  onOpen: (id: string) => void;
  onCreate: (mode: "solo" | "multiplayer") => void;
  onDelete: (id: string) => void;
}) {
  const visibleCareers = careers.filter((item) => item.visible);
  const pageCount = Math.max(1, Math.ceil(visibleCareers.length / CAREERS_PAGE_SIZE));
  const [page, setPage] = useState(0);
  const currentPage = Math.min(page, pageCount - 1);
  const pageCareers = visibleCareers.slice(currentPage * CAREERS_PAGE_SIZE, currentPage * CAREERS_PAGE_SIZE + CAREERS_PAGE_SIZE);

  return (
    <div className="card start-hero">
      <h2>Suas carreiras</h2>
      <p className="muted">Escolha uma carreira para continuar ou comece uma nova temporada.</p>
      {visibleCareers.length ? (
        <>
          <div className="club-grid career-grid">
            {pageCareers.map((item) => (
              <CareerCard key={item.id} item={item} onOpen={() => onOpen(item.id)} onDelete={() => onDelete(item.id)} />
            ))}
          </div>
          {pageCount > 1 && (
            <div className="chips" style={{ justifyContent: "center", alignItems: "center" }}>
              <button className="btn-secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>‹ Anterior</button>
              <span className="muted small">Página {currentPage + 1} de {pageCount}</span>
              <button className="btn-secondary" disabled={currentPage === pageCount - 1} onClick={() => setPage(currentPage + 1)}>Próxima ›</button>
            </div>
          )}
        </>
      ) : <p className="muted">Você ainda não tem nenhuma carreira.</p>}
      <h3>Nova carreira</h3>
      <div className="start-options">
        <button className="start-card" onClick={() => onCreate("solo")}>
          <b>👤 Carreira solo</b>
          <span className="muted small">Você controla um clube; os demais são controlados pela IA.</span>
        </button>
        <button className="start-card" onClick={() => onCreate("multiplayer")}>
          <b>👥 Carreira multiplayer</b>
          <span className="muted small">Crie a temporada e convide amigos para controlar outros clubes.</span>
        </button>
      </div>
    </div>
  );
}

function AuthScreen() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [register, setRegister] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = register
      ? await authClient.signUp.email({ name, email, password })
      : await authClient.signIn.email({ email, password });
    setBusy(false);
    if (result.error) setError(result.error.message ?? "Não foi possível entrar");
  };
  return (
    <AuthShell>
      <div className="auth-brand"><span>⚽</span><b>Seja Técnico</b></div>
      <form className="auth-card" onSubmit={submit}>
        <span className="auth-kicker">{register ? "NOVA CONTA" : "BEM-VINDO DE VOLTA"}</span>
        <h1>{register ? "Comece sua carreira" : "Entre para comandar"}</h1>
        <p>Monte seu elenco, defina a tática e leve seu clube ao topo.</p>
        <div className="auth-fields">
          {register && <label>Nome<input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>}
          <label>E-mail<input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label>Senha<input required type="password" minLength={8} autoComplete={register ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn-primary auth-submit" disabled={busy}>{busy ? "Aguarde…" : register ? "Criar conta" : "Entrar"}</button>
        <p className="auth-switch">{register ? "Já tem uma conta?" : "Ainda não tem conta?"} <button type="button" className="btn-link" onClick={() => setRegister(!register)}>{register ? "Entrar" : "Criar conta"}</button></p>
      </form>
      <p className="auth-foot">Seu progresso fica salvo com segurança no servidor.</p>
    </AuthShell>
  );
}

function AuthShell({ children }: { children: React.ReactNode }) {
  return <main className="auth-page"><div className="auth-orb auth-orb-a" /><div className="auth-orb auth-orb-b" /><section className="auth-content">{children}</section></main>;
}

function InviteJoin({ token, onJoined }: { token: string; onJoined: (career: ServerCareer) => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const join = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const joined = await careerApi.joinInvite(token);
      onJoined(await careerApi.get(joined.careerId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível entrar na carreira");
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell>
      <div className="auth-brand"><span>⚽</span><b>Seja Técnico</b></div>
      <form className="auth-card" onSubmit={join}>
        <span className="auth-kicker">CONVITE DE CARREIRA</span>
        <h1>Entrar no lobby</h1>
        <p>Você escolherá seu clube junto com os outros participantes no lobby multiplayer.</p>
        {error && <p className="error">{error}</p>}
        <button className="btn-primary auth-submit" disabled={busy}>{busy ? "Entrando…" : "Entrar no lobby"}</button>
      </form>
    </AuthShell>
  );
}

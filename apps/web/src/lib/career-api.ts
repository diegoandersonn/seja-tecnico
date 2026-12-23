import type { MatchOptions, MatchResult, MatchSetup, Position, SetPieceTakers, SimulationMode, Tactics } from "@seja/engine";
import type { WorldCareer } from "@seja/engine/world/types";
import type { TransferAction } from "@seja/engine/world/transfers";

export interface PreparedMatch {
  home: MatchSetup;
  away: MatchSetup;
  options: MatchOptions;
  seed: number;
}

export interface ServerCareer {
  id: string;
  version: number;
  state: WorldCareer;
  ownerId: string;
  clubId: string;
  role: "owner" | "member";
}

interface CareerMatch {
  date: string;
  comp: string;
  opponent: string;
  home: boolean;
}

export interface CareerListItem {
  id: string;
  clubId: string;
  year: number;
  date: string;
  updatedAt: string;
  role: "owner" | "member";
  visible: boolean;
  summary?: {
    multiplayer: boolean;
    budget: number;
    titles: number;
    played: number;
    league: { name: string; position: number; points: number; played: number } | null;
    upcoming: CareerMatch[];
    last: (CareerMatch & { goals: number; against: number; outcome: "V" | "E" | "D" }) | null;
  };
  others?: { name: string; clubId: string }[];
}

export type CareerAction =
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

export class CareerApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { ...init, headers: { "content-type": "application/json", ...init?.headers }, credentials: "include" });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new CareerApiError(body?.error ?? "Não foi possível comunicar com o servidor", res.status);
  }
  return res.status === 204 ? (undefined as T) : (res.json() as Promise<T>);
}

export const careerApi = {
  list: () => request<{ careers: CareerListItem[] }>("/careers"),
  get: (id: string) => request<ServerCareer>(`/careers/${id}`),
  /** undefined quando nada mudou desde `version` */
  changes: (id: string, version: number) => request<ServerCareer | undefined>(`/careers/${id}?since=${version}`),
  create: (startYear: 2026 | 2027, clubId: string | undefined, multiplayer = false) => request<ServerCareer>("/careers", { method: "POST", body: JSON.stringify({ startYear, clubId, multiplayer }) }),
  remove: (id: string) => request<void>(`/careers/${id}`, { method: "DELETE" }),
  multiplayer: (id: string) =>
    request<{ ownerId: string; clubId: string; role: "owner" | "member"; lobby?: { inviteSent: boolean; started: boolean }; members: { userId: string; clubId: string; role: string; readyFixtureId: string | null; ready: boolean; lastSeenAt: string | null; online: boolean; name: string }[]; availableClubs: string[] }>(`/careers/${id}/multiplayer`),
  createInvite: (id: string) => request<{ token: string }>(`/careers/${id}/invites`, { method: "POST" }),
  startMultiplayer: (id: string) => request<ServerCareer>(`/careers/${id}/multiplayer/start`, { method: "POST" }),
  selectLobbyClub: (id: string, clubId: string) => request<{ clubId: string }>(`/careers/${id}/multiplayer/club`, { method: "POST", body: JSON.stringify({ clubId }) }),
  removeLobbyMember: (id: string, memberId: string) => request<void>(`/careers/${id}/multiplayer/members/${memberId}`, { method: "DELETE" }),
  invite: (token: string) => request<{ careerId: string; availableClubs: string[] }>(`/invites/${token}`),
  joinInvite: (token: string) => request<{ careerId: string }>(`/invites/${token}/join`, { method: "POST", body: JSON.stringify({}) }),
  setReady: (careerId: string, fixtureId: string, ready: boolean) =>
    request<void>(`/careers/${careerId}/fixtures/${fixtureId}/ready`, { method: "POST", body: JSON.stringify({ ready }) }),
  startLive: (careerId: string, fixtureId: string) =>
    request<{ liveId: string; initial: MatchResult; state: string }>(`/careers/${careerId}/live/${fixtureId}/start`, { method: "POST" }),
  live: (id: string) =>
    request<{
      id: string; state: "lobby" | "live" | "paused" | "finished"; step: number; snapshot: MatchResult; pausedByUserId: string | null; canResume: boolean;
      manager: { tactics: Tactics; subsUsed: number; players: { id: string; name: string; position: Position; slot: Position; slotIndex: number; onPitch: boolean; available: boolean; energy: number; ovr: number }[] };
      presence: Record<string, { lastSeenAt: string; disconnectedAt?: string }>;
    }>(`/live/${id}`),
  pollLive: (id: string, from: number, minutes = 1) =>
    request<{ plays: NonNullable<MatchResult["plays"]>; finished: boolean; minute: number; state: string }>(`/live/${id}/poll`, { method: "POST", body: JSON.stringify({ from, minutes }) }),
  heartbeatLive: (id: string) => request<{ state: string }>(`/live/${id}/heartbeat`, { method: "POST" }),
  pauseLive: (id: string) => request<void>(`/live/${id}/pause`, { method: "POST" }),
  resumeLive: (id: string) => request<void>(`/live/${id}/resume`, { method: "POST" }),
  liveTactics: (id: string, tactics: Partial<Tactics>) => request<void>(`/live/${id}/tactics`, { method: "POST", body: JSON.stringify({ tactics }) }),
  liveSubstitute: (id: string, outId: string, inId: string) => request<void>(`/live/${id}/substitute`, { method: "POST", body: JSON.stringify({ outId, inId }) }),
  action: (career: ServerCareer, action: CareerAction) =>
    request<{ state: WorldCareer; version: number; result?: MatchResult; userFixtureId?: string; seasonOver?: boolean; prepared?: PreparedMatch; notice?: string }>(`/careers/${career.id}/actions`, {
      method: "POST",
      body: JSON.stringify({ type: action.type, action, version: career.version }),
    }),
};

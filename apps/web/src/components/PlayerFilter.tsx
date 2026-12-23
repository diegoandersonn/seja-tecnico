"use client";

import { useMemo, useState } from "react";
import { LINE_OF, POSITION_LABEL, overall, type Player, type Position } from "@seja/engine";
import { playerValue } from "@seja/engine/career";

export type SortKey = "number" | "name" | "position" | "age" | "overall" | "potential" | "value" | "price" | "condition" | "bargain";

export interface PlayerFilterState {
  search: string;
  /** "" = todas; "GK" | "DEF" | "MID" | "ATT" = setor; ou posição específica */
  position: string;
  number: string;
  ageMin: string;
  ageMax: string;
  valueMin: string;
  valueMax: string;
  ovrMin: string;
  potMin: string;
  sort: SortKey;
  dir: "asc" | "desc";
}

export const EMPTY_FILTER: PlayerFilterState = {
  search: "",
  position: "",
  number: "",
  ageMin: "",
  ageMax: "",
  valueMin: "",
  valueMax: "",
  ovrMin: "",
  potMin: "",
  sort: "overall",
  dir: "desc",
};

const POS_ORDER: Position[] = ["GK", "RB", "CB", "LB", "CDM", "CM", "CAM", "RM", "LM", "RW", "LW", "ST"];
const LINES: [string, string][] = [
  ["GK", "Goleiros"],
  ["DEF", "Defensores"],
  ["MID", "Meio-campistas"],
  ["ATT", "Atacantes"],
];

const strip = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Cache dos valores derivados do jogador (overall, valor e nome sem acento):
 *  os objetos do estado são imutáveis entre renders, então não precisa recalcular a cada tecla. */
const derivedCache = new WeakMap<Player, { ovr: number; value: number; name: string }>();
function derived(p: Player) {
  let d = derivedCache.get(p);
  if (!d) {
    d = { ovr: overall(p), value: playerValue(p), name: strip(p.name) };
    derivedCache.set(p, d);
  }
  return d;
}

/** Filtra e ordena uma lista de itens que contêm um jogador. Valores extras (preço, condição) via `get`. */
export function usePlayerFilter<T>(
  items: T[],
  player: (item: T) => Player,
  get: Partial<Record<"price" | "condition", (item: T) => number>> = {},
  initial: Partial<PlayerFilterState> = {},
) {
  const [f, setF] = useState<PlayerFilterState>({ ...EMPTY_FILTER, ...initial });

  const list = useMemo(() => {
    const q = strip(f.search.trim());
    const num = (s: string) => (s === "" ? undefined : Number(s));
    const [ageMin, ageMax, vMin, vMax, oMin, n, pMin] = [num(f.ageMin), num(f.ageMax), num(f.valueMin), num(f.valueMax), num(f.ovrMin), num(f.number), num(f.potMin)];
    const out = items.filter((it) => {
      const p = player(it);
      if (q && !derived(p).name.includes(q)) return false;
      if (f.position) {
        const isLine = ["GK", "DEF", "MID", "ATT"].includes(f.position);
        if (isLine ? LINE_OF[p.position] !== f.position : p.position !== f.position) return false;
      }
      if (n !== undefined && p.number !== n) return false;
      const age = p.age ?? 0;
      if (ageMin !== undefined && age < ageMin) return false;
      if (ageMax !== undefined && age > ageMax) return false;
      const value = get.price ? get.price(it) : derived(p).value;
      if (vMin !== undefined && value < vMin) return false;
      if (vMax !== undefined && value > vMax) return false;
      if (oMin !== undefined && derived(p).ovr < oMin) return false;
      if (pMin !== undefined && Math.max(derived(p).ovr, p.potential ?? 0) < pMin) return false;
      return true;
    });
    const key = (it: T): number | string => {
      const p = player(it);
      switch (f.sort) {
        case "number":
          return p.number;
        case "name":
          return derived(p).name;
        case "position":
          return POS_ORDER.indexOf(p.position);
        case "age":
          return p.age ?? 0;
        case "value":
          return derived(p).value;
        case "price":
          return get.price ? get.price(it) : derived(p).value;
        case "condition":
          return get.condition ? get.condition(it) : 100;
        case "potential":
          return Math.max(derived(p).ovr, p.potential ?? 0);
        case "bargain": {
          // custo-benefício: overall acima de 60 por milhão gasto
          const price = get.price ? get.price(it) : derived(p).value;
          return (derived(p).ovr - 60) / Math.max(0.3, price);
        }
        default:
          return derived(p).ovr;
      }
    };
    const sign = f.dir === "asc" ? 1 : -1;
    return out.sort((a, b) => {
      const ka = key(a);
      const kb = key(b);
      return (ka < kb ? -1 : ka > kb ? 1 : 0) * sign || derived(player(b)).ovr - derived(player(a)).ovr;
    });
  }, [items, player, get, f]);

  /** Clique no cabeçalho: ordena pela coluna (clicar de novo inverte). */
  const sortBy = (sort: SortKey) =>
    setF((x) => ({ ...x, sort, dir: x.sort === sort ? (x.dir === "asc" ? "desc" : "asc") : sort === "name" || sort === "number" || sort === "position" ? "asc" : "desc" }));

  return { filter: f, setFilter: setF, list, sortBy };
}

export function SortTh({ label, k, f, sortBy, title }: { label: string; k: SortKey; f: PlayerFilterState; sortBy: (k: SortKey) => void; title?: string }) {
  return (
    <th className="sortable" onClick={() => sortBy(k)} title={title ?? "Ordenar"}>
      {label}
      {f.sort === k ? (f.dir === "asc" ? " ▲" : " ▼") : ""}
    </th>
  );
}

export function PlayerFilterBar({
  f,
  set,
  total,
  shown,
  valueLabel = "Valor (mi)",
  extra,
  showPotential,
  hidePosition = false,
}: {
  f: PlayerFilterState;
  set: (f: PlayerFilterState) => void;
  total: number;
  shown: number;
  valueLabel?: string;
  extra?: React.ReactNode;
  showPotential?: boolean;
  /** A tela pode manter este filtro visível em uma barra própria. */
  hidePosition?: boolean;
}) {
  const field = (k: keyof PlayerFilterState) => ({
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => set({ ...f, [k]: e.target.value }),
  });
  const active = Object.entries(EMPTY_FILTER).some(([k, v]) => k !== "sort" && k !== "dir" && f[k as keyof PlayerFilterState] !== v);
  return (
    <div className="pf-bar">
      {!hidePosition && (
        <div className="pf-lines">
          <button className={`chip ${f.position === "" ? "active" : ""}`} onClick={() => set({ ...f, position: "" })}>Todos</button>
          {LINES.map(([k, v]) => (
            <button key={k} className={`chip ${f.position === k ? "active" : ""}`} onClick={() => set({ ...f, position: f.position === k ? "" : k })}>{v}</button>
          ))}
        </div>
      )}
      <div className="pf-fields">
        <input placeholder="🔍 Nome" {...field("search")} className="pf-search" />
        {!hidePosition && (
          <select {...field("position")}>
            <option value="">Posição</option>
            {LINES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            {POS_ORDER.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
          </select>
        )}
        <input type="number" placeholder="Nº" min={1} max={99} {...field("number")} className="pf-num" />
        <span className="pf-range">
          Idade <input type="number" placeholder="mín" {...field("ageMin")} /> – <input type="number" placeholder="máx" {...field("ageMax")} />
        </span>
        <span className="pf-range">
          {valueLabel} <input type="number" step="0.5" placeholder="mín" {...field("valueMin")} /> – <input type="number" step="0.5" placeholder="máx" {...field("valueMax")} />
        </span>
        <span className="pf-range">
          OVR ≥ <input type="number" placeholder="—" {...field("ovrMin")} />
        </span>
        {showPotential && (
          <span className="pf-range">
            POT ≥ <input type="number" placeholder="—" {...field("potMin")} />
          </span>
        )}
        {extra}
        <span className="muted small">{shown === total ? `${total} jogadores` : `${shown} de ${total}`}</span>
        {active && (
          <button className="btn-link" onClick={() => set({ ...EMPTY_FILTER, sort: f.sort, dir: f.dir })}>limpar filtros</button>
        )}
      </div>
    </div>
  );
}

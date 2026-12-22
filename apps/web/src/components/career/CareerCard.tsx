import { WORLD } from "@seja/data";
import { fmtDate } from "@seja/engine/world/dates";
import type { CareerListItem } from "@/lib/career-api";
import Crest from "./Crest";

const clubName = (id: string) => WORLD.clubs[id]?.name ?? id;

export default function CareerCard({ item, onOpen, onDelete }: { item: CareerListItem; onOpen: () => void; onDelete: () => void }) {
  const club = WORLD.clubs[item.clubId];
  const { summary, others = [] } = item;
  return (
    <div className="club-card career-card" style={{ borderTopColor: club?.colors.primary }}>
      <button className="club-card-open" onClick={onOpen}>
        <div className="club-top">
          <Crest id={item.clubId} size="small" />
          <div className="cc-title">
            <b>{clubName(item.clubId)}</b>
            <span className="muted small">Temporada {item.year} · {fmtDate(item.date, false)}</span>
          </div>
          {summary && <span className="tag">{summary.multiplayer ? "👥 Multiplayer" : "👤 Solo"}</span>}
        </div>
        {summary && (
          <>
            <div className="cc-stats">
              <div><span>{summary.league?.name ?? "Liga"}</span><b>{summary.league?.played ? `${summary.league.position}º · ${summary.league.points} pts` : summary.league ? "Não estreou" : "—"}</b></div>
              <div><span>Jogos</span><b>{summary.played}</b></div>
              <div><span>Orçamento</span><b>{summary.budget.toFixed(1)} mi</b></div>
              <div><span>Títulos</span><b>{summary.titles || "—"}</b></div>
            </div>
            {summary.next && (
              <div className="cc-line">
                <span className="muted">Próximo</span>
                <Crest id={summary.next.opponent} size="xs" />
                <span>{clubName(summary.next.opponent)} ({summary.next.home ? "casa" : "fora"})</span>
                <span className="muted small">{fmtDate(summary.next.date, false)} · {summary.next.comp}</span>
              </div>
            )}
            {summary.last && (
              <div className="cc-line">
                <span className="muted">Último</span>
                <span className={`form form-${{ V: "W", E: "D", D: "L" }[summary.last.outcome]}`}>{summary.last.outcome}</span>
                <span>{summary.last.goals} x {summary.last.against} {clubName(summary.last.opponent)}</span>
                <span className="muted small">{summary.last.comp}</span>
              </div>
            )}
          </>
        )}
        {others.length > 0 && (
          <span className="muted small">
            Com {others.map((o) => (WORLD.clubs[o.clubId] ? `${o.name} (${clubName(o.clubId)})` : o.name)).join(", ")}
          </span>
        )}
      </button>
      <div className="cc-foot">
        <span className="muted small">
          {item.role === "owner" ? "Administrador" : "Participante"} · salva em {new Date(item.updatedAt).toLocaleDateString("pt-BR")}
        </span>
        {item.role === "owner" && (
          <button className="btn-link small club-card-delete" onClick={() => confirm(`Apagar a carreira no ${clubName(item.clubId)}? Isso não pode ser desfeito.`) && onDelete()}>
            🗑 Apagar carreira
          </button>
        )}
      </div>
    </div>
  );
}

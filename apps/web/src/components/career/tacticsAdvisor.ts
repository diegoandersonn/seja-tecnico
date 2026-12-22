import { FORMATIONS, LINE_OF, POSITION_LABEL, ROLE_INFO, attrValue, familiarity, overallAt, type Player, type Tactics, type TeamData } from "@seja/engine";
import { computeStrength, createTeamState } from "@seja/engine/state";
import type { TeamStrength } from "@seja/engine";
import type { SquadStatus } from "@seja/engine/season";

export interface Advice {
  tone: "warn" | "bad" | "good" | "info";
  text: string;
}

export function strengthOf(team: TeamData, tactics: Tactics, lineup: string[], condition?: Record<string, number>): TeamStrength {
  try {
    return computeStrength(createTeamState("home", { team, tactics, lineup }, condition));
  } catch {
    return { overall: 0, attack: 0, midfield: 0, defense: 0, goalkeeping: 0 };
  }
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Assistente técnico: incoerências e sugestões a partir dos atributos do elenco escalado. */
export function adviseTactics(team: TeamData, tactics: Tactics, lineup: string[], status?: SquadStatus, unavailable?: Set<string>): Advice[] {
  const out: Advice[] = [];
  const slots = FORMATIONS[tactics.formation] ?? [];
  const byId = new Map(team.players.map((p) => [p.id, p]));
  const xi = lineup.map((id, i) => ({ p: byId.get(id), slot: slots[i], i })).filter((x): x is { p: Player; slot: (typeof slots)[number]; i: number } => !!x.p);
  const line = (l: string) => xi.filter((x) => LINE_OF[x.slot] === l).map((x) => x.p);
  const cbs = xi.filter((x) => x.slot === "CB").map((x) => x.p);
  const mids = line("MID");
  const wides = xi.filter((x) => ["LB", "RB", "LM", "RM", "LW", "RW"].includes(x.slot)).map((x) => x.p);
  const fwds = line("ATT");

  // disponibilidade e encaixe
  for (const x of xi) {
    if (unavailable?.has(x.p.id)) out.push({ tone: "bad", text: `${x.p.name} está indisponível (lesão ou suspensão) e não vai jogar.` });
    const fam = familiarity(x.p.position, x.slot);
    if (fam < 0.9) out.push({ tone: fam < 0.8 ? "bad" : "warn", text: `${x.p.name} (${POSITION_LABEL[x.p.position]}) improvisado como ${POSITION_LABEL[x.slot]}: rende ${Math.round(fam * 100)}% (${overallAt(x.p, x.slot)} de overall).` });
    const cond = status?.condition[x.p.id] ?? 100;
    if (cond < 75 && !unavailable?.has(x.p.id)) out.push({ tone: "warn", text: `${x.p.name} está cansado (${Math.round(cond)}%): rende menos e cansa antes.` });
  }

  // coerência tática
  const cbPace = avg(cbs.map((p) => p.attributes.pace));
  if (tactics.defensiveLine === "high" && cbs.length && cbPace < 66)
    out.push({ tone: "warn", text: `Linha alta com zagueiros lentos (velocidade média ${Math.round(cbPace)}): risco de bola nas costas e contra-ataques.` });
  if (tactics.offsideTrap && cbs.length && avg(cbs.map((p) => p.attributes.defending)) < 72)
    out.push({ tone: "warn", text: "Linha de impedimento exige zagueiros bem posicionados; com esta dupla, o risco de falhar é maior." });
  const midPass = avg(mids.map((p) => p.attributes.passing));
  if ((tactics.style === "tiki-taka" || tactics.passingStyle === "short") && mids.length && midPass < 70)
    out.push({ tone: "warn", text: `Toque curto com meio-campo de passe ${Math.round(midPass)}: mais erros de passe. Considere o passe misto.` });
  const widePass = avg(wides.map((p) => p.attributes.passing));
  if (tactics.width === "wide" && wides.length && widePass < 66)
    out.push({ tone: "warn", text: `Amplitude aberta com alas de cruzamento fraco (${Math.round(widePass)}): os cruzamentos rendem pouco.` });
  const stamina = avg(xi.map((x) => x.p.attributes.stamina));
  if ((tactics.pressing >= 4 || tactics.style === "gegenpress") && stamina < 72)
    out.push({ tone: "warn", text: `Pressão alta com elenco de pouco fôlego (resistência média ${Math.round(stamina)}): o time cai no segundo tempo.` });
  const fwdPace = avg(fwds.map((p) => p.attributes.pace));
  if (tactics.style === "counter" && fwds.length && fwdPace < 72)
    out.push({ tone: "warn", text: `Contra-ataque com atacantes lentos (velocidade ${Math.round(fwdPace)}): a transição perde força.` });
  if (tactics.style === "long-ball" && !fwds.some((p) => attrValue(p, "heading") >= 75))
    out.push({ tone: "warn", text: "Bola longa sem um atacante forte no jogo aéreo: os lançamentos viram rebotes do adversário." });

  // funções
  for (const [k, role] of Object.entries(tactics.roles ?? {})) {
    const x = xi[Number(k)];
    if (!x) continue;
    if (role === "st-target" && attrValue(x.p, "heading") < 70) out.push({ tone: "warn", text: `${x.p.name} como ${ROLE_INFO[role].label} tem cabeceio fraco (${attrValue(x.p, "heading")}).` });
    if (role === "st-pace" && x.p.attributes.pace < 75) out.push({ tone: "warn", text: `${x.p.name} como ${ROLE_INFO[role].label} não é rápido (${x.p.attributes.pace}).` });
    if (role === "winger-inside" && x.p.attributes.shooting < 68) out.push({ tone: "warn", text: `${x.p.name} como ${ROLE_INFO[role].label} finaliza pouco (${x.p.attributes.shooting}).` });
    if (role === "fullback-attack" && x.p.attributes.stamina < 70) out.push({ tone: "info", text: `${x.p.name} sobe muito como ${ROLE_INFO[role].label}, mas tem pouca resistência.` });
  }

  // banco
  const bench = (tactics.bench ?? []).filter((id) => byId.has(id) && !lineup.includes(id));
  if (bench.length && !bench.some((id) => byId.get(id)?.position === "GK")) out.push({ tone: "warn", text: "Nenhum goleiro entre os relacionados." });
  if (!tactics.captain) out.push({ tone: "info", text: "Defina um capitão: ele ajuda o time a se recuperar quando sofre gol." });

  // pontos fortes
  if (fwds.length && fwdPace >= 80 && tactics.style !== "counter" && tactics.passingStyle !== "direct")
    out.push({ tone: "good", text: `Seus atacantes são muito rápidos (${Math.round(fwdPace)}): contra-ataque ou passe direto exploram isso.` });
  if (mids.length && midPass >= 78 && tactics.style !== "tiki-taka")
    out.push({ tone: "good", text: `Meio-campo de passe ${Math.round(midPass)}: o tiki-taka tende a render bem.` });
  if (!out.some((a) => a.tone === "bad" || a.tone === "warn")) out.unshift({ tone: "good", text: "Tática coerente com o elenco escalado. 👍" });
  return out;
}

/** Sugestões contra o próximo adversário. */
export function adviseVsOpponent(mine: TeamStrength, opp: TeamStrength, oppTeam: TeamData, myTeam: TeamData, myLineup: string[]): Advice[] {
  const out: Advice[] = [];
  const byId = new Map(myTeam.players.map((p) => [p.id, p]));
  const myFwdPace = avg(myLineup.map((id) => byId.get(id)).filter((p): p is Player => !!p && LINE_OF[p.position] === "ATT").map((p) => p.attributes.pace));
  if (mine.attack - opp.defense >= 3) out.push({ tone: "good", text: "Seu ataque é superior à defesa deles: mentalidade ofensiva pode render gols." });
  if (opp.attack - mine.defense >= 3) out.push({ tone: "warn", text: "O ataque deles supera a sua defesa: linha mais baixa e mentalidade equilibrada protegem o gol." });
  if (opp.midfield - mine.midfield >= 3) out.push({ tone: "warn", text: "Eles dominam o meio-campo: passe direto ou contra-ataque evitam perder a bola no meio." });
  if (mine.midfield - opp.midfield >= 3) out.push({ tone: "good", text: "Você domina o meio-campo: toque curto e posse cansam o adversário." });
  if (oppTeam.tactics.defensiveLine === "high" && myFwdPace >= 76) out.push({ tone: "good", text: `Eles jogam com linha alta e seus atacantes são rápidos (${Math.round(myFwdPace)}): enfiadas e contra-ataque.` });
  if (oppTeam.tactics.width === "narrow") out.push({ tone: "info", text: "Eles fecham o meio: amplitude aberta e cruzamentos encontram espaço." });
  if (oppTeam.tactics.pressing >= 4) out.push({ tone: "info", text: "Eles pressionam muito: o time deles tende a cansar no 2º tempo; guarde substituições ofensivas." });
  if (opp.goalkeeping >= 78) out.push({ tone: "info", text: "Goleiro adversário forte: finalizações de longe rendem pouco." });
  if (!out.length) out.push({ tone: "info", text: "Times equilibrados: detalhes (cansaço, bola parada) devem decidir." });
  return out;
}

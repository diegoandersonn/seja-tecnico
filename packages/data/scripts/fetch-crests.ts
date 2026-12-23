/**
 * Baixa os escudos reais dos clubes do mundo da carreira (logos públicos da ESPN e TheSportsDB) para
 * apps/web/public/crests/<id>.png e grava a lista dos que existem em packages/data/dist/crests.json.
 * Uso: npm run crests   (rode de novo para completar os que faltarem)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const ROOT = join(__dirname, "..");
const OUT_DIR = join(ROOT, "..", "..", "apps", "web", "public", "crests");
const LIST = join(ROOT, "dist", "crests.json");
const world = JSON.parse(readFileSync(join(ROOT, "dist", "world.json"), "utf8")) as {
  clubs: Record<string, { id: string; name: string; shortName: string; country: string }>;
};

const LEAGUES = [
  "bra.1", "bra.2", "bra.3", "bra.copa_do_brazil", "bra.camp.paulista", "bra.camp.carioca", "bra.camp.mineiro", "bra.camp.gaucho",
  "conmebol.libertadores", "conmebol.sudamericana", "fifa.cwc",
  "arg.1", "uru.1", "par.1", "chi.1", "col.1", "ecu.1", "per.1", "bol.1", "ven.1", "mex.1", "fra.1", "ksa.1", "rsa.1", "eng.1", "esp.1", "por.1",
];

const COUNTRY: Record<string, string> = {
  bra: "BRA", arg: "ARG", uru: "URU", par: "PAR", chi: "CHI", col: "COL", ecu: "ECU", per: "PER", bol: "BOL", ven: "VEN", mex: "MEX", fra: "FRA", ksa: "KSA", rsa: "RSA", eng: "ENG", esp: "ESP", por: "POR",
};

const COUNTRY_NAME: Record<string, string> = {
  BRA: "Brazil", ARG: "Argentina", URU: "Uruguay", PAR: "Paraguay", CHI: "Chile", COL: "Colombia", ECU: "Ecuador", PER: "Peru", BOL: "Bolivia", VEN: "Venezuela", MEX: "Mexico", FRA: "France", KSA: "Saudi Arabia", RSA: "South Africa", ENG: "England", ESP: "Spain", POR: "Portugal",
};

/** Nomes que não batem automaticamente: id do clube -> nome na ESPN. */
const ALIASES: Record<string, string> = {
  "operario-ferroviario": "Operário PR",
  "operario-ms": "Operário MS",
  ceov: "CEOV Operário",
  caxias: "Caxias do Sul",
  barra: "Barra FC",
  ferroviaria: "Ferroviaria",
  maranhao: "Maranhao",
  maringa: "Maringá",
  "santa-cruz-pe": "Santa Cruz",
  "deportes-la-serena": "La Serena",
  recoleta: "Deportivo Recoleta",
  "universidad-catolica-ecu": "Universidad Católica (Quito)",
};

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(fc|ec|sc|cf|club|clube|esporte|futebol|de|do|da|cd|ca)\b/g, " ")
    .replace(/[^a-z0-9]/g, "");

interface EspnTeam { displayName: string; shortDisplayName?: string; abbreviation?: string; location?: string; logos?: { href: string }[] }
interface SportsDbTeam { strTeam: string; strCountry: string; strBadge?: string }
interface WikiSearchResult { pageid: number; title: string }
interface WikiPage { thumbnail?: { source: string } }

let nextSportsDbRequestAt = 0;

async function sportsDbLogo(name: string, country: string) {
  const wait = nextSportsDbRequestAt - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  nextSportsDbRequestAt = Date.now() + 1_100;
  const res = await fetch(`https://www.thesportsdb.com/api/v1/json/123/searchteams.php?t=${encodeURIComponent(name)}`);
  if (!res.ok) return;
  const json = await res.json() as { teams?: SportsDbTeam[] };
  return json.teams?.find((team) => norm(team.strTeam) === norm(name) && team.strCountry === COUNTRY_NAME[country])?.strBadge;
}

function significantTerms(name: string) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((term) => term.length >= 3 && !["futebol", "clube", "club", "esporte", "atletico", "football"].includes(term));
}

async function wikipediaLogo(name: string) {
  const base = "https://pt.wikipedia.org/w/api.php";
  const search = await fetch(`${base}?action=query&list=search&srsearch=${encodeURIComponent(`${name} futebol`)}&srlimit=5&format=json`, { headers: { "User-Agent": "SejaTecnico/0.1 crest importer" } });
  if (!search.ok) return;
  const results = (await search.json() as { query?: { search?: WikiSearchResult[] } }).query?.search ?? [];
  const terms = significantTerms(name);
  const match = results.find((result) => {
    const title = norm(result.title);
    const matched = terms.filter((term) => title.includes(term)).length;
    return terms.length > 0 && matched === terms.length && (terms.length > 1 || title.includes(terms[0]));
  });
  if (!match) return;
  const page = await fetch(`${base}?action=query&pageids=${match.pageid}&prop=pageimages&piprop=thumbnail&pithumbsize=256&format=json`, { headers: { "User-Agent": "SejaTecnico/0.1 crest importer" } });
  if (!page.ok) return;
  const pages = (await page.json() as { query?: { pages?: Record<string, WikiPage> } }).query?.pages;
  return pages?.[String(match.pageid)]?.thumbnail?.source;
}

async function main() {
  // procura primeiro na liga do país do clube (evita Juventus-SP virar a Juventus, Nacional-URU virar Nacional-PAR)
  const byCountry = new Map<string, Map<string, string>>();
  for (const league of LEAGUES) {
    const country = COUNTRY[league.split(".")[0]] ?? "*";
    const map = byCountry.get(country) ?? new Map<string, string>();
    byCountry.set(country, map);
    const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/teams`);
    if (!res.ok) continue;
    const json = (await res.json()) as { sports: { leagues: { teams: { team: EspnTeam }[] }[] }[] };
    for (const { team } of json.sports[0]?.leagues[0]?.teams ?? []) {
      const logo = team.logos?.[0]?.href;
      if (!logo) continue;
      for (const n of [team.displayName, team.shortDisplayName, team.location]) if (n && !map.has(norm(n))) map.set(norm(n), logo);
    }
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const found: string[] = [];
  const missing: string[] = [];
  for (const club of Object.values(world.clubs)) {
    const file = join(OUT_DIR, `${club.id}.png`);
    if (existsSync(file)) {
      found.push(club.id);
      continue;
    }
    const keys = [norm(ALIASES[club.id] ?? club.name), norm(club.id.replace(/-/g, " "))];
    const maps = club.country === "BRA" ? [byCountry.get("BRA")] : [byCountry.get(club.country), byCountry.get("*")];
    const logo = maps.flatMap((m) => keys.map((k) => m?.get(k))).find(Boolean);
    const sportsDb = logo ? undefined : await sportsDbLogo(ALIASES[club.id] ?? club.name, club.country);
    const fallback = sportsDb ?? (logo ? undefined : await wikipediaLogo(ALIASES[club.id] ?? club.name));
    if (!logo && !fallback) {
      missing.push(`${club.id} (${club.name})`);
      continue;
    }
    const res = fallback
      ? await fetch(fallback)
      : await fetch(`https://a.espncdn.com/combiner/i?img=${new URL(logo!).pathname}&w=128&h=128`);
    if (!res.ok) {
      missing.push(`${club.id} (${club.name}) — download falhou`);
      continue;
    }
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    found.push(club.id);
  }

  writeFileSync(LIST, JSON.stringify(found.sort()) + "\n");
  console.log(`${found.length} escudos, ${missing.length} sem escudo:`);
  for (const m of missing) console.log("  " + m);
}

main();

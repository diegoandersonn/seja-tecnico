/**
 * Baixa os escudos reais dos clubes do mundo da carreira (logos públicos da ESPN) para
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
  "arg.1", "uru.1", "par.1", "chi.1", "col.1", "ecu.1", "per.1", "bol.1", "ven.1", "mex.1", "fra.1", "ksa.1", "rsa.1",
];

const COUNTRY: Record<string, string> = {
  bra: "BRA", arg: "ARG", uru: "URU", par: "PAR", chi: "CHI", col: "COL", ecu: "ECU", per: "PER", bol: "BOL", ven: "VEN", mex: "MEX", fra: "FRA", ksa: "KSA", rsa: "RSA",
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
    if (!logo) {
      missing.push(`${club.id} (${club.name})`);
      continue;
    }
    const path = new URL(logo).pathname;
    const res = await fetch(`https://a.espncdn.com/combiner/i?img=${path}&w=128&h=128`);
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

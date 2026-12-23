// npm run dev:amigo -- https://xxxx.trycloudflare.com — quem entra na partida.
// Sobe só o site local, apontando o /api para a API de quem rodou `npm run dev:online`.
import { npm, run, waitFor } from "./proc.mjs";

const raw = process.argv[2] ?? process.env.API_URL;
if (!raw || !/^https?:\/\//.test(raw)) {
  console.error(
    [
      "Passe a URL que apareceu para quem está hospedando (npm run dev:online):",
      "  npm run dev:amigo -- https://xxxx.trycloudflare.com",
    ].join("\n"),
  );
  process.exit(1);
}
const apiUrl = raw.replace(/\/+$/, "");

console.log(`Conferindo a API em ${apiUrl} ...`);
if (!(await waitFor(`${apiUrl}/health`, 20_000))) {
  console.error(
    "A API não respondeu. Confira se a URL está certa e se o `npm run dev:online` continua rodando do outro lado.",
  );
  process.exit(1);
}
console.log("API ok. Subindo o site...");

// a porta 3000 importa: é a origem que a API aceita para login e sessão
run("site", npm, ["run", "dev"], {
  env: { PORT: "3000", API_URL: apiUrl },
  onLine(line) {
    if (/ready in/i.test(line)) {
      // depois da própria linha "Ready" do Next
      setImmediate(() => console.log(`\nPronto! Abra http://localhost:3000 (jogando na API ${apiUrl}).\n`));
    }
    return true;
  },
});

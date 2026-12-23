// npm run dev:online — quem hospeda a partida.
// Sobe a API e o site locais e abre um túnel público (Cloudflare) só para a API.
// Os amigos rodam o próprio site com `npm run dev:amigo -- <url>` e jogam na sua API.
import { hasCommand, npm, run, shutdown, waitFor } from "./proc.mjs";

if (!hasCommand("cloudflared")) {
  console.error(
    [
      "Falta o cloudflared (o túnel público). Instale e rode de novo:",
      "  macOS:   brew install cloudflared",
      "  Windows: winget install --id Cloudflare.cloudflared",
      "  Linux:   https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/",
    ].join("\n"),
  );
  process.exit(1);
}

// os dois sites (o seu e o do amigo) rodam em http://localhost:3000,
// que é a origem que a API aceita para login e sessão
run("api", npm, ["run", "dev:api"], { env: { PORT: "4000", WEB_URL: "http://localhost:3000" } });
run("site", npm, ["run", "dev"], { env: { PORT: "3000", API_URL: undefined } });

let tunnelUrl;
run("túnel", "cloudflared", ["tunnel", "--no-autoupdate", "--url", "http://localhost:4000"], {
  onLine(line) {
    const match = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (match && !tunnelUrl) {
      tunnelUrl = match[0];
      announce(tunnelUrl);
    }
    // o cloudflared é muito falante: mostra só erros
    return /ERR|error/i.test(line);
  },
});

async function announce(url) {
  console.log("\nTúnel criado, esperando a API responder por ele...");
  const ok = await waitFor(`${url}/health`);
  if (!ok) {
    console.error("A API não respondeu pelo túnel em 90s. Confira os logs [api] e [túnel] acima.");
    shutdown(1);
    return;
  }
  const line = "=".repeat(72);
  console.log(
    [
      "",
      line,
      "  Pronto! Tudo rodando.",
      "",
      "  Você:        abra http://localhost:3000",
      "  Seu amigo:   na pasta do projeto, rode",
      "",
      `      npm run dev:amigo -- ${url}`,
      "",
      "               e abra http://localhost:3000 na máquina dele.",
      "",
      "  Ctrl+C aqui derruba tudo (a URL muda a cada execução).",
      line,
      "",
    ].join("\n"),
  );
}

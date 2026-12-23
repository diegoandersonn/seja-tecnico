// Utilitários compartilhados por dev-online.mjs e dev-amigo.mjs:
// sobe processos com a saída prefixada e derruba tudo junto no Ctrl+C.
import { spawn, spawnSync } from "node:child_process";

const isWindows = process.platform === "win32";
const children = new Set();

/** Roda um comando com cada linha da saída prefixada por `[label]`. */
export function run(label, command, args, { env = {}, onLine } = {}) {
  // valor undefined remove a variável herdada do shell
  const childEnv = { ...process.env, ...env };
  for (const [key, value] of Object.entries(childEnv)) if (value === undefined) delete childEnv[key];
  const child = spawn(command, args, {
    env: childEnv,
    stdio: ["ignore", "pipe", "pipe"],
    shell: isWindows,
    // grupo de processos próprio: permite matar npm + filhos (tsx, next) de uma vez
    detached: !isWindows,
  });
  children.add(child);

  let buffer = "";
  const onData = (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (onLine?.(line) === false) continue;
      if (line.trim()) console.log(`[${label}] ${line}`);
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);

  child.on("exit", (code) => {
    children.delete(child);
    if (!shuttingDown) {
      console.error(`\n[${label}] encerrou (código ${code}). Derrubando o resto...`);
      shutdown(code ?? 1);
    }
  });
  child.on("error", (error) => {
    console.error(`[${label}] não consegui iniciar: ${error.message}`);
    shutdown(1);
  });
  return child;
}

let shuttingDown = false;

export function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    try {
      if (isWindows) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
      else process.kill(-child.pid, "SIGTERM");
    } catch {
      // processo já tinha saído
    }
  }
  setTimeout(() => process.exit(code), 500);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

/** O comando existe no PATH? */
export function hasCommand(command) {
  const probe = spawnSync(isWindows ? "where" : "which", [command], { stdio: "ignore" });
  return probe.status === 0;
}

/** Espera `url` responder 2xx, tentando por até `timeoutMs`. */
export async function waitFor(url, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
      if (response.ok) return true;
    } catch {
      // ainda não subiu
    }
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
  return false;
}

export const npm = isWindows ? "npm.cmd" : "npm";

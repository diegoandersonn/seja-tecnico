import { serve } from "@hono/node-server";
import { cors } from "hono/cors";
import { Hono } from "hono";
import { auth } from "./auth";
import { runMigrations } from "./db";
import { env } from "./env";
import { apiError, gameRoutes } from "./routes";

const app = new Hono();

app.use(
  "*",
  cors({
    origin: env.webUrl,
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "DELETE", "OPTIONS"],
    credentials: true,
  }),
);

app.onError((error, c) => {
  const known = apiError(error);
  if (known) return c.json({ error: known.message }, known.status);
  console.error(error);
  return c.json({ error: "Erro interno do servidor" }, 500);
});

app.all("/api/auth/*", (c) => auth.handler(c.req.raw));
app.route("/api", gameRoutes);
app.get("/health", (c) => c.json({ ok: true }));

await runMigrations();
serve({ fetch: app.fetch, port: env.port });
console.info(`API disponível em http://localhost:${env.port}`);

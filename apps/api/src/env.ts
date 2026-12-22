/** Configuração do servidor (variáveis de ambiente, com padrões para desenvolvimento local). */
export const env = {
  port: Number(process.env.PORT ?? 4000),
  /** endereço público do site (o Next repassa /api para este servidor) */
  webUrl: process.env.WEB_URL ?? "http://localhost:3000",
  /** sem DATABASE_URL, usa o PGlite (Postgres embutido) gravando em .data/ */
  databaseUrl: process.env.DATABASE_URL,
  pgliteDir: process.env.PGLITE_DIR ?? ".data/pglite",
  authSecret: process.env.BETTER_AUTH_SECRET ?? "dev-secret-troque-em-producao-0123456789abcdef",
  googleClientId: process.env.GOOGLE_CLIENT_ID,
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
};

export const googleEnabled = !!(env.googleClientId && env.googleClientSecret);

import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { migrate as migratePg } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { mkdirSync } from "node:fs";
import { env } from "../env";
import * as schema from "./schema";

/** Postgres de verdade (DATABASE_URL) ou PGlite local, com a mesma API do Drizzle. */
function connect() {
  if (env.databaseUrl) {
    const client = postgres(env.databaseUrl, { max: 10 });
    const db = drizzlePg(client, { schema });
    return { db, migrate: () => migratePg(db, { migrationsFolder: "drizzle" }) };
  }
  mkdirSync(env.pgliteDir, { recursive: true });
  const client = new PGlite(env.pgliteDir);
  const db = drizzlePglite(client, { schema });
  return { db: db as unknown as ReturnType<typeof drizzlePg<typeof schema>>, migrate: () => migratePglite(db, { migrationsFolder: "drizzle" }) };
}

const conn = connect();
export const db = conn.db;
export const runMigrations = conn.migrate;

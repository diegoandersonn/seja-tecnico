import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export * from "./auth-schema";

/** Carreira compartilhável. `userId` é o criador/administrador e o estado completo fica em `state`. */
export const career = pgTable(
  "career",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clubId: text("club_id").notNull(),
    year: integer("year").notNull(),
    date: text("date").notNull(),
    state: jsonb("state").notNull(),
    /** incrementa a cada ação: evita que duas abas sobrescrevam uma à outra */
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("career_user_idx").on(t.userId)],
);

/** Técnico humano e clube que ele controla dentro de uma carreira. */
export const careerMember = pgTable(
  "career_member",
  {
    careerId: text("career_id")
      .notNull()
      .references(() => career.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clubId: text("club_id").notNull(),
    role: text("role").notNull().default("member"),
    readyFixtureId: text("ready_fixture_id"),
    /** Último heartbeat (polling do painel/lobby): vazio/sem sinal = offline. */
    lastSeenAt: timestamp("last_seen_at"),
    joinedAt: timestamp("joined_at").defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.careerId, t.userId] }), uniqueIndex("career_member_club_unique").on(t.careerId, t.clubId), index("career_member_user_idx").on(t.userId)],
);

/** Link de acesso compartilhável. Somente o hash do token é persistido. */
export const careerInvite = pgTable(
  "career_invite",
  {
    id: text("id").primaryKey(),
    careerId: text("career_id")
      .notNull()
      .references(() => career.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    expiresAt: timestamp("expires_at"),
  },
  (t) => [uniqueIndex("career_invite_token_unique").on(t.tokenHash), index("career_invite_career_idx").on(t.careerId)],
);

/** Sessão persistida de uma partida multiplayer; comandos permitem reconstruir o motor após restart. */
export const liveMatch = pgTable(
  "live_match",
  {
    id: text("id").primaryKey(),
    careerId: text("career_id").notNull().references(() => career.id, { onDelete: "cascade" }),
    fixtureId: text("fixture_id").notNull(),
    state: text("state").notNull().default("lobby"),
    homeUserId: text("home_user_id").references(() => user.id, { onDelete: "set null" }),
    awayUserId: text("away_user_id").references(() => user.id, { onDelete: "set null" }),
    prepared: jsonb("prepared").notNull(),
    commands: jsonb("commands").notNull().default([]),
    step: integer("step").notNull().default(0),
    pausedByUserId: text("paused_by_user_id").references(() => user.id, { onDelete: "set null" }),
    presence: jsonb("presence").notNull().default({}),
    result: jsonb("result"),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("live_match_fixture_unique").on(t.careerId, t.fixtureId), index("live_match_career_idx").on(t.careerId)],
);

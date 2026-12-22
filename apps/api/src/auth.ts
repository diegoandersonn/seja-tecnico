import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { db } from "./db";
import * as schema from "./db/schema";
import { env, googleEnabled } from "./env";

export const auth = betterAuth({
  baseURL: env.webUrl,
  secret: env.authSecret,
  trustedOrigins: [env.webUrl],
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: { enabled: true, minPasswordLength: 8 },
  socialProviders: googleEnabled ? { google: { clientId: env.googleClientId!, clientSecret: env.googleClientSecret! } } : {},
});

export type Session = typeof auth.$Infer.Session;

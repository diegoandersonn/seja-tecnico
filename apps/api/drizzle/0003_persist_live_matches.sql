CREATE TABLE "live_match" (
  "id" text PRIMARY KEY NOT NULL,
  "career_id" text NOT NULL,
  "fixture_id" text NOT NULL,
  "state" text DEFAULT 'lobby' NOT NULL,
  "home_user_id" text,
  "away_user_id" text,
  "prepared" jsonb NOT NULL,
  "commands" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "step" integer DEFAULT 0 NOT NULL,
  "paused_by_user_id" text,
  "presence" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "result" jsonb,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "live_match" ADD CONSTRAINT "live_match_career_id_career_id_fk" FOREIGN KEY ("career_id") REFERENCES "public"."career"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "live_match" ADD CONSTRAINT "live_match_home_user_id_user_id_fk" FOREIGN KEY ("home_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "live_match" ADD CONSTRAINT "live_match_away_user_id_user_id_fk" FOREIGN KEY ("away_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "live_match" ADD CONSTRAINT "live_match_paused_by_user_id_user_id_fk" FOREIGN KEY ("paused_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "live_match_fixture_unique" ON "live_match" USING btree ("career_id","fixture_id");
--> statement-breakpoint
CREATE INDEX "live_match_career_idx" ON "live_match" USING btree ("career_id");

CREATE TABLE "career_member" (
  "career_id" text NOT NULL,
  "user_id" text NOT NULL,
  "club_id" text NOT NULL,
  "role" text DEFAULT 'member' NOT NULL,
  "ready_fixture_id" text,
  "joined_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "career_member_career_id_user_id_pk" PRIMARY KEY("career_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "career_invite" (
  "id" text PRIMARY KEY NOT NULL,
  "career_id" text NOT NULL,
  "token_hash" text NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "expires_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "career_member" ADD CONSTRAINT "career_member_career_id_career_id_fk" FOREIGN KEY ("career_id") REFERENCES "public"."career"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "career_member" ADD CONSTRAINT "career_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "career_invite" ADD CONSTRAINT "career_invite_career_id_career_id_fk" FOREIGN KEY ("career_id") REFERENCES "public"."career"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "career_invite" ADD CONSTRAINT "career_invite_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "career_member_club_unique" ON "career_member" USING btree ("career_id","club_id");
--> statement-breakpoint
CREATE INDEX "career_member_user_idx" ON "career_member" USING btree ("user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "career_invite_token_unique" ON "career_invite" USING btree ("token_hash");
--> statement-breakpoint
CREATE INDEX "career_invite_career_idx" ON "career_invite" USING btree ("career_id");

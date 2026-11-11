ALTER TABLE "guest_access" ADD COLUMN "demo_team_id" uuid;--> statement-breakpoint
ALTER TABLE "guest_access" ADD COLUMN "used_calls" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "guest_access" ADD CONSTRAINT "guest_access_demo_team_id_teams_id_fk" FOREIGN KEY ("demo_team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;
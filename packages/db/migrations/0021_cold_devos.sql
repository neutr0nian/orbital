CREATE TABLE "assistant_audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" text NOT NULL,
	"executor" text DEFAULT 'orb' NOT NULL,
	"turn_id" uuid,
	"action_id" uuid,
	"team_id" uuid,
	"event" text NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assistant_team_policies" (
	"team_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"allow_writes" boolean DEFAULT true NOT NULL,
	"allow_messages" boolean DEFAULT true NOT NULL,
	"allow_scheduling" boolean DEFAULT true NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assistant_turns" ADD COLUMN "sources" jsonb;--> statement-breakpoint
ALTER TABLE "assistant_turns" ADD COLUMN "policy_version" text;--> statement-breakpoint
ALTER TABLE "assistant_audit_events" ADD CONSTRAINT "assistant_audit_events_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_audit_events" ADD CONSTRAINT "assistant_audit_events_turn_id_assistant_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."assistant_turns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_audit_events" ADD CONSTRAINT "assistant_audit_events_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_team_policies" ADD CONSTRAINT "assistant_team_policies_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_team_policies" ADD CONSTRAINT "assistant_team_policies_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assistant_audit_turn_idx" ON "assistant_audit_events" USING btree ("turn_id","created_at");
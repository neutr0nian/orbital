CREATE TABLE "call_participants" (
	"call_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"state" text DEFAULT 'invited' NOT NULL,
	"source" text DEFAULT 'invited' NOT NULL,
	"joined_at" timestamp with time zone,
	"left_at" timestamp with time zone,
	"lease_at" timestamp with time zone,
	"connection_id" uuid,
	CONSTRAINT "call_participants_call_id_user_id_pk" PRIMARY KEY("call_id","user_id"),
	CONSTRAINT "call_participant_state_check" CHECK ("call_participants"."state" in ('invited','connecting','joined','left','declined','missed'))
);
--> statement-breakpoint
CREATE TABLE "calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"created_by" text NOT NULL,
	"conversation_id" uuid,
	"status" text DEFAULT 'ringing' NOT NULL,
	"starts_at" timestamp with time zone,
	"duration_minutes" integer DEFAULT 30 NOT NULL,
	"ended_at" timestamp with time zone,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "call_status_check" CHECK ("calls"."status" in ('scheduled','ringing','active','ended','cancelled'))
);
--> statement-breakpoint
ALTER TABLE "call_participants" ADD CONSTRAINT "call_participants_call_id_calls_id_fk" FOREIGN KEY ("call_id") REFERENCES "public"."calls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_participants" ADD CONSTRAINT "call_participants_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "call_participant_user_idx" ON "call_participants" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "one_connected_call_per_user" ON "call_participants" USING btree ("user_id") WHERE "call_participants"."state" in ('connecting','joined');--> statement-breakpoint
CREATE INDEX "calls_schedule_idx" ON "calls" USING btree ("status","starts_at");
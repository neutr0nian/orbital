CREATE TABLE "fix_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"release_date" text,
	"status" text DEFAULT 'unreleased' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fix_version_status_check" CHECK ("fix_versions"."status" in ('unreleased','released'))
);
--> statement-breakpoint
CREATE TABLE "sprint_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" integer GENERATED ALWAYS AS IDENTITY (sequence name "sprint_tickets_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"team_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"type" text DEFAULT 'task' NOT NULL,
	"status" text DEFAULT 'backlog' NOT NULL,
	"priority" text DEFAULT 'medium' NOT NULL,
	"points" integer,
	"assignee_id" text,
	"sprint_id" uuid,
	"fix_version_id" uuid,
	"created_by" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sprint_tickets_number_unique" UNIQUE("number"),
	CONSTRAINT "ticket_status_check" CHECK ("sprint_tickets"."status" in ('backlog','planned','in_progress','review','done')),
	CONSTRAINT "ticket_priority_check" CHECK ("sprint_tickets"."priority" in ('low','medium','high','urgent')),
	CONSTRAINT "ticket_type_check" CHECK ("sprint_tickets"."type" in ('task','bug','story')),
	CONSTRAINT "ticket_points_check" CHECK ("sprint_tickets"."points" BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE "sprints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"name" text NOT NULL,
	"goal" text DEFAULT '' NOT NULL,
	"start_date" text NOT NULL,
	"duration_days" integer DEFAULT 14 NOT NULL,
	"status" text DEFAULT 'planned' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sprint_duration_check" CHECK ("sprints"."duration_days" BETWEEN 1 AND 90),
	CONSTRAINT "sprint_status_check" CHECK ("sprints"."status" in ('planned','active','completed'))
);
--> statement-breakpoint
ALTER TABLE "fix_versions" ADD CONSTRAINT "fix_versions_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sprint_tickets" ADD CONSTRAINT "sprint_tickets_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sprint_tickets" ADD CONSTRAINT "sprint_tickets_assignee_id_user_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sprint_tickets" ADD CONSTRAINT "sprint_tickets_sprint_id_sprints_id_fk" FOREIGN KEY ("sprint_id") REFERENCES "public"."sprints"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sprint_tickets" ADD CONSTRAINT "sprint_tickets_fix_version_id_fix_versions_id_fk" FOREIGN KEY ("fix_version_id") REFERENCES "public"."fix_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sprint_tickets" ADD CONSTRAINT "sprint_tickets_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sprints" ADD CONSTRAINT "sprints_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fix_version_team_name_unique" ON "fix_versions" USING btree ("team_id","name");--> statement-breakpoint
CREATE INDEX "sprint_tickets_team_number_idx" ON "sprint_tickets" USING btree ("team_id","number");--> statement-breakpoint
CREATE INDEX "sprint_tickets_sprint_idx" ON "sprint_tickets" USING btree ("sprint_id");--> statement-breakpoint
CREATE INDEX "sprint_tickets_version_idx" ON "sprint_tickets" USING btree ("fix_version_id");--> statement-breakpoint
CREATE INDEX "sprints_team_idx" ON "sprints" USING btree ("team_id");--> statement-breakpoint
CREATE UNIQUE INDEX "one_active_sprint_per_team" ON "sprints" USING btree ("team_id") WHERE "sprints"."status"='active';
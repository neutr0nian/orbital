CREATE TABLE "personal_widget_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"date" text,
	"completed" integer DEFAULT 0 NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "widget_kind_check" CHECK ("personal_widget_items"."kind" in ('todo','note','event')),
	CONSTRAINT "widget_completed_check" CHECK ("personal_widget_items"."completed" in (0,1))
);
--> statement-breakpoint
ALTER TABLE "personal_widget_items" ADD CONSTRAINT "personal_widget_items_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "personal_widget_owner_idx" ON "personal_widget_items" USING btree ("user_id","kind");
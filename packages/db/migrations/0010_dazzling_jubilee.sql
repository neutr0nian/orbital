-- Presence connections are transient leases. Clients refresh them on their next heartbeat.
DELETE FROM "presence_connections";--> statement-breakpoint
ALTER TABLE "presence_connections" ADD COLUMN "session_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "presence_connections" ADD CONSTRAINT "presence_connections_session_id_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."session"("id") ON DELETE cascade ON UPDATE no action;
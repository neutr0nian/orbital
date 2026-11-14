CREATE TABLE "ticket_completions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"assignee_id" text,
	"sprint_id" uuid,
	"title" text NOT NULL,
	"number" integer NOT NULL,
	"points" integer,
	"completed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX ticket_completions_assignee_date ON ticket_completions(assignee_id, completed_at);
--> statement-breakpoint
CREATE FUNCTION record_ticket_completion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'done' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'done') THEN
    INSERT INTO ticket_completions(ticket_id,team_id,assignee_id,sprint_id,title,number,points)
    VALUES(NEW.id,NEW.team_id,NEW.assignee_id,NEW.sprint_id,NEW.title,NEW.number,NEW.points);
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER ticket_completion_record AFTER INSERT OR UPDATE OF status ON sprint_tickets
FOR EACH ROW EXECUTE FUNCTION record_ticket_completion();

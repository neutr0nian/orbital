import { pool } from "@teamspace/db";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { auth } from "./auth.js";
import { callAccessSql } from "./calls.js";
export async function homeRoutes(app: FastifyInstance) {
  app.get("/api/home/work-history", async (req, reply) => {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });
    if (!session)
      return reply.code(401).send({ error: "Sign in to view work history." });
    const result = await pool.query(
      `SELECT DISTINCT ON (c.ticket_id) c.ticket_id AS "ticketId",c.team_id AS "teamId",c.title,c.number,c.points,c.completed_at AS "completedAt",c.sprint_id AS "sprintId",s.name AS "sprintName" FROM ticket_completions c JOIN team_members tm ON tm.team_id=c.team_id AND tm.user_id=$1 JOIN sprint_tickets t ON t.id=c.ticket_id LEFT JOIN sprints s ON s.id=c.sprint_id WHERE c.assignee_id=$1 ORDER BY c.ticket_id,c.completed_at DESC,c.id DESC`,
      [session.user.id],
    );
    return { items: result.rows };
  });
  app.get<{ Querystring: { day?: string; timezone?: string } }>(
    "/api/home",
    async (req, reply) => {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });
      if (!session)
        return reply.code(401).send({ error: "Sign in to view Home." });
      let day: string, timezone: string;
      try {
        day = z.iso.date().parse(req.query.day);
        timezone = z
          .string()
          .max(100)
          .parse(req.query.timezone ?? "UTC");
        new Intl.DateTimeFormat("en", { timeZone: timezone }).format();
      } catch {
        return reply
          .code(400)
          .send({ error: "Use a valid local date and timezone." });
      }
      const c = await pool.connect();
      try {
        await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
        const uid = session.user.id;
        const stats = (
          await c.query(
            `WITH visible AS(SELECT t.* FROM sprint_tickets t JOIN team_members tm ON tm.team_id=t.team_id AND tm.user_id=$1) SELECT (SELECT count(*)::int FROM visible WHERE assignee_id=$1 AND status!='done') AS "myOpen",(SELECT count(*)::int FROM visible WHERE status='in_progress') AS "teamInProgress",(SELECT count(*)::int FROM visible WHERE status='review') AS "teamReview",(SELECT count(*)::int FROM sprints s JOIN team_members tm ON tm.team_id=s.team_id AND tm.user_id=$1 WHERE s.status='active') AS "activeSprints"`,
            [uid],
          )
        ).rows[0];
        const myTickets = (
          await c.query(
            `SELECT t.id,t.number,t.title,t.team_id AS "teamId",team.name AS "teamName",t.status,t.priority FROM sprint_tickets t JOIN team_members tm ON tm.team_id=t.team_id AND tm.user_id=$1 JOIN teams team ON team.id=t.team_id WHERE t.assignee_id=$1 AND t.status!='done' ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,t.updated_at DESC,t.number DESC LIMIT 8`,
            [uid],
          )
        ).rows;
        const sprints = (
          await c.query(
            `SELECT s.id,s.name,s.team_id AS "teamId",team.name AS "teamName",s.start_date AS "startDate",(s.start_date::date+s.duration_days-1)::text AS "endDate",count(t.id)::int AS total,count(t.id) FILTER(WHERE t.status='done')::int AS done,coalesce(sum(t.points),0)::int AS points,coalesce(sum(t.points) FILTER(WHERE t.status='done'),0)::int AS "donePoints" FROM sprints s JOIN team_members tm ON tm.team_id=s.team_id AND tm.user_id=$1 JOIN teams team ON team.id=s.team_id LEFT JOIN sprint_tickets t ON t.sprint_id=s.id AND t.team_id=s.team_id WHERE s.status='active' GROUP BY s.id,team.name ORDER BY s.start_date::date+s.duration_days,s.id LIMIT 6`,
            [uid],
          )
        ).rows;
        const deadlines = (
          await c.query(
            `WITH visible AS(SELECT s.id,'sprint' AS kind,s.name,s.team_id AS "teamId",team.name AS "teamName",(s.start_date::date+s.duration_days-1)::text AS date FROM sprints s JOIN team_members tm ON tm.team_id=s.team_id AND tm.user_id=$1 JOIN teams team ON team.id=s.team_id WHERE s.status='active' UNION ALL SELECT v.id,'version',v.name,v.team_id,team.name,v.release_date FROM fix_versions v JOIN team_members tm ON tm.team_id=v.team_id AND tm.user_id=$1 JOIN teams team ON team.id=v.team_id WHERE v.status='unreleased' AND v.release_date IS NOT NULL) , ranked AS(SELECT *,row_number() OVER(PARTITION BY (date::date<$2::date) ORDER BY date,id) AS rn FROM visible WHERE date::date <= $2::date+14) SELECT id,kind,name,"teamId","teamName",date FROM ranked WHERE rn<=6 ORDER BY date,id`,
            [uid, day],
          )
        ).rows;
        const agenda = (
          await c.query(
            `SELECT * FROM(SELECT vc.id,'call' AS kind,vc.title,vc.starts_at AS "startsAt",NULL::text AS date,vc.status FROM calls vc WHERE ${callAccessSql} AND ((vc.status IN ('active','ringing') AND vc.starts_at IS NULL) OR (vc.status IN ('scheduled','active') AND timezone($3,vc.starts_at)::date <= $2::date+7 AND vc.starts_at+make_interval(mins=>vc.duration_minutes)>now())) UNION ALL SELECT w.id,'event',w.title,NULL::timestamptz,w.date,NULL::text FROM personal_widget_items w WHERE w.user_id=$1 AND w.kind='event' AND w.date::date BETWEEN $2::date AND $2::date+7) upcoming ORDER BY CASE WHEN status IN ('active','ringing') THEN 0 ELSE 1 END,coalesce(date,timezone($3,"startsAt")::date::text),"startsAt" NULLS FIRST,id LIMIT 10`,
            [uid, day, timezone],
          )
        ).rows;
        await c.query("COMMIT");
        return {
          stats,
          myTickets,
          sprints,
          deadlines,
          agenda,
          generatedAt: new Date().toISOString(),
        };
      } catch (error) {
        await c.query("ROLLBACK");
        req.log.error(error);
        return reply
          .code(500)
          .send({ error: "Unable to load Home. Please try again." });
      } finally {
        c.release();
      }
    },
  );
}

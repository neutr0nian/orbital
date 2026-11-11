import { pool } from "@teamspace/db";
import { chatDocumentText } from "@teamspace/shared";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance } from "fastify";
import { z, ZodError } from "zod";
import { auth } from "./auth.js";
import {
  claimImageReferences,
  ContentError,
  normalizeContent,
  requireTicket,
} from "./content-images.js";
export async function ticketContentRoutes(app: FastifyInstance) {
  const actors = new WeakMap<object, string>();
  app.addHook("preHandler", async (req, reply) => {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });
    if (!session) return reply.code(401).send({ error: "Unauthorized" });
    if (
      req.method !== "GET" &&
      req.headers.origin !== (process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173")
    )
      return reply.code(403).send({ error: "Origin not allowed." });
    actors.set(req, session.user.id);
    reply.header("Cache-Control", "no-store");
  });
  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof ContentError)
      return reply.code(error.status).send({ error: error.message });
    if (error instanceof ZodError)
      return reply.code(400).send({ error: "Check the comment fields." });
    return reply
      .code(500)
      .send({ error: "Unable to load or save this comment." });
  });
  const fields = `m.id,m.ticket_id AS "ticketId",m.body,m.content,m.author_id AS "authorId",u.name AS "authorName",u.image AS "authorImage",m.created_at AS "createdAt"`;
  app.get<{
    Params: { teamId: string; id: string };
    Querystring: { before?: string };
  }>("/api/sprints/teams/:teamId/tickets/:id/comments", async (req) => {
    const id = z.string().uuid().parse(req.params.id),
      ticket = await requireTicket(pool, id, actors.get(req)!);
    if (ticket.team_id !== z.string().uuid().parse(req.params.teamId))
      throw new ContentError(404, "Ticket not found.");
    const before = req.query.before
      ? z.string().uuid().parse(req.query.before)
      : null;
    const rows = (
      await pool.query(
        `SELECT ${fields} FROM ticket_comments m JOIN "user" u ON u.id=m.author_id WHERE m.ticket_id=$1 AND ($2::uuid IS NULL OR (m.created_at,m.id)<(SELECT created_at,id FROM ticket_comments WHERE id=$2 AND ticket_id=$1)) ORDER BY m.created_at DESC,m.id DESC LIMIT 51`,
        [id, before],
      )
    ).rows;
    return {
      items: rows.slice(0, 50).reverse(),
      nextCursor: rows.length > 50 ? rows[49].id : null,
    };
  });
  app.post<{ Params: { teamId: string; id: string } }>(
    "/api/sprints/teams/:teamId/tickets/:id/comments",
    async (req) => {
      const input = z
        .object({
          clientId: z.string().uuid(),
          body: z.string().max(10000),
          content: z.unknown().optional(),
        })
        .strict()
        .parse(req.body);
      const content = input.content ? normalizeContent(input.content) : null,
        body = content ? chatDocumentText(content).trim() : input.body.trim();
      if (!body || body.length > 10000)
        throw new ContentError(
          400,
          "Comments must contain between 1 and 10,000 characters.",
        );
      const uid = actors.get(req)!,
        id = z.string().uuid().parse(req.params.id),
        c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query("SELECT id FROM sprint_tickets WHERE id=$1 FOR UPDATE", [
          id,
        ]);
        const ticket = await requireTicket(c, id, uid);
        if (ticket.team_id !== z.string().uuid().parse(req.params.teamId))
          throw new ContentError(404, "Ticket not found.");
        const previous = (
          await c.query(
            "SELECT id FROM ticket_comments WHERE ticket_id=$1 AND author_id=$2 AND client_id=$3",
            [id, uid, input.clientId],
          )
        ).rows[0];
        let commentId = previous?.id;
        if (!commentId) {
          await claimImageReferences(c, uid, content, { ticketId: id });
          commentId = (
            await c.query(
              "INSERT INTO ticket_comments(ticket_id,author_id,client_id,body,content) VALUES($1,$2,$3,$4,$5) RETURNING id",
              [
                id,
                uid,
                input.clientId,
                body,
                content ? JSON.stringify(content) : null,
              ],
            )
          ).rows[0].id;
        }
        const result = (
          await c.query(
            `SELECT ${fields} FROM ticket_comments m JOIN "user" u ON u.id=m.author_id WHERE m.id=$1`,
            [commentId],
          )
        ).rows[0];
        await c.query("COMMIT");
        return result;
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
    },
  );
}

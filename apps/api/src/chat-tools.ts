import { pool } from "@teamspace/db";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { PoolClient } from "pg";
import { z } from "zod";
import { pageAccessSelect } from "./pages.js";
const uuid = z.string().uuid();
export const messageSelect = `m.id,CASE WHEN m.assistant_turn_id IS NULL THEN m.body ELSE 'Orb response. Open this thread to verify current access.' END AS body,CASE WHEN m.assistant_turn_id IS NULL THEN m.content ELSE NULL END AS content,m.assistant_action_id AS "assistantActionId",m.assistant_turn_id AS "assistantTurnId",m.parent_message_id AS "parentMessageId",m.author_id AS "authorId",u.name AS "authorName",u.image AS "authorImage",m.created_at AS "createdAt",(SELECT count(*)::int FROM messages r WHERE r.conversation_id=m.conversation_id AND r.parent_message_id=m.id) AS "replyCount",EXISTS(SELECT 1 FROM message_pins pin WHERE pin.message_id=m.id) AS pinned, ($3::text IS NOT NULL) AS "canPin"`;
export function registerChatTools(
  app: FastifyInstance,
  actor: (r: FastifyRequest) => string,
  access: (c: PoolClient, id: string, uid: string) => Promise<unknown>,
  sessionId: (request: FastifyRequest) => string,
) {
  async function scoped<T>(
    request: FastifyRequest,
    raw: string,
    fn: (c: PoolClient, id: string, uid: string) => Promise<T>,
  ) {
    const id = uuid.parse(raw),
      uid = actor(request),
      c = await pool.connect();
    try {
      await c.query("BEGIN");
      await access(c, id, uid);
      const result = await fn(c, id, uid);
      await c.query("COMMIT");
      return result;
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
  }
  for (const method of ["POST", "DELETE"] as const)
    app.route<{ Params: { id: string } }>({
      method,
      url: "/api/chat/conversations/:id/favorite",
      handler: (request) =>
        scoped(request, request.params.id, async (c, id, uid) => {
          if (method === "POST")
            await c.query(
              "INSERT INTO conversation_favorites(user_id,conversation_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
              [uid, id],
            );
          else
            await c.query(
              "DELETE FROM conversation_favorites WHERE user_id=$1 AND conversation_id=$2",
              [uid, id],
            );
          return { ok: true };
        }),
    });
  app.get<{
    Params: { id: string };
    Querystring: { q?: string; type?: string };
  }>("/api/chat/conversations/:id/resources", async (request) =>
    scoped(request, request.params.id, async (c, _id, uid) => {
      const q = z
        .string()
        .trim()
        .max(200)
        .parse(request.query.q ?? "");
      const type = z
        .enum(["page", "ticket"])
        .parse(request.query.type ?? "page");
      const term = "%" + q.replace(/[\\%_]/g, "\\$&") + "%";
      if (type === "page")
        return (
          await c.query(
            `SELECT id,title,'page' AS type,('/pages/'||id) AS href FROM (${pageAccessSelect}) available WHERE role IS NOT NULL AND title ILIKE $2 ORDER BY "updatedAt" DESC,id LIMIT 12`,
            [uid, term],
          )
        ).rows;
      return (
        await c.query(
          `SELECT t.id,('ORB-'||t.number||' · '||t.title) AS title,'ticket' AS type,('/sprints/tickets?team='||t.team_id||'&q=ORB-'||t.number) AS href FROM sprint_tickets t JOIN team_members tm ON tm.team_id=t.team_id AND tm.user_id=$1 WHERE t.title ILIKE $2 OR ('ORB-'||t.number) ILIKE $2 ORDER BY t.updated_at DESC,t.id LIMIT 12`,
          [uid, term],
        )
      ).rows;
    }),
  );
  app.get<{ Params: { id: string }; Querystring: { q?: string } }>(
    "/api/chat/conversations/:id/mention-options",
    async (request) =>
      scoped(request, request.params.id, async (c, id, _uid) => {
        const q = z
          .string()
          .trim()
          .max(100)
          .parse(request.query.q ?? "")
          .toLowerCase();
        const conversation = (
          await c.query("SELECT kind,team_id FROM conversations WHERE id=$1", [
            id,
          ])
        ).rows[0];
        const result = (
          await c.query(
            `SELECT u.id,u.name AS label,u.image,u.email FROM "user" u WHERE u.id IN (SELECT user_id FROM conversation_members WHERE conversation_id=$1 UNION SELECT user_id FROM team_members WHERE team_id=$2) AND (lower(u.name) LIKE $3 OR lower(u.email) LIKE $3) ORDER BY lower(u.name),u.id LIMIT 10`,
            [id, conversation.team_id, q.replace(/[\\%_]/g, "\\$&") + "%"],
          )
        ).rows;
        if ("orb".startsWith(q) || "orbital".startsWith(q))
          result.unshift({
            id: "orbital",
            label: "Orb",
            image: null,
            email: "Assistant",
          });
        if (conversation.kind === "team" && "team".startsWith(q))
          result.unshift({
            id: "team",
            label: "team",
            image: null,
            email: "Notify all current Team members",
          });
        return result;
      }),
  );
  app.get<{
    Params: { id: string };
    Querystring: {
      q?: string;
      pinned?: string;
      starred?: string;
      before?: string;
    };
  }>("/api/chat/conversations/:id/find", async (request, reply) =>
    scoped(request, request.params.id, async (c, id, uid) => {
      const q = z
        .string()
        .trim()
        .max(200)
        .parse(request.query.q ?? "");
      const starred =
        z
          .enum(["0", "1"])
          .parse(request.query.pinned ?? request.query.starred ?? "0") === "1";
      const before = request.query.before
        ? uuid.parse(request.query.before)
        : null;
      if (
        before &&
        !(
          await c.query(
            "SELECT 1 FROM messages WHERE id=$1 AND conversation_id=$2",
            [before, id],
          )
        ).rowCount
      )
        return reply.code(400).send({ error: "Invalid search cursor." });
      const rows = (
        await c.query(
          `SELECT ${messageSelect} FROM messages m JOIN "user" u ON u.id=m.author_id WHERE m.conversation_id=$1 AND ($2='' OR (m.assistant_turn_id IS NULL AND m.body ILIKE $2 ESCAPE '\\')) AND (NOT $4::boolean OR EXISTS(SELECT 1 FROM message_pins pin WHERE pin.message_id=m.id)) AND ($5::uuid IS NULL OR (m.created_at,m.id)<(SELECT created_at,id FROM messages WHERE id=$5 AND conversation_id=$1)) ORDER BY m.created_at DESC,m.id DESC LIMIT 31`,
          [
            id,
            q ? "%" + q.replace(/[\\%_]/g, "\\$&") + "%" : "",
            uid,
            starred,
            before,
          ],
        )
      ).rows;
      return {
        messages: rows.slice(0, 30),
        nextCursor: rows.length > 30 ? rows[29].id : null,
      };
    }),
  );
  app.get<{ Params: { id: string; messageId: string } }>(
    "/api/chat/conversations/:id/messages/:messageId",
    async (request, reply) =>
      scoped(request, request.params.id, async (c, id, uid) => {
        const row = (
          await c.query(
            `SELECT ${messageSelect} FROM messages m JOIN "user" u ON u.id=m.author_id WHERE m.conversation_id=$1 AND m.id=$2`,
            [id, uuid.parse(request.params.messageId), uid],
          )
        ).rows[0];
        return row ?? reply.code(404).send({ error: "Message not found." });
      }),
  );
  for (const method of ["POST", "DELETE"] as const)
    app.route<{ Params: { id: string; messageId: string } }>({
      method,
      url: "/api/chat/conversations/:id/messages/:messageId/pin",
      handler: async (request, reply) =>
        scoped(request, request.params.id, async (c, id, uid) => {
          const mid = uuid.parse(request.params.messageId);
          if (
            !(
              await c.query(
                "SELECT 1 FROM messages WHERE id=$1 AND conversation_id=$2",
                [mid, id],
              )
            ).rowCount
          )
            return reply.code(404).send({ error: "Message not found." });
          if (method === "POST")
            await c.query(
              "INSERT INTO message_pins(pinned_by,message_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
              [uid, mid],
            );
          else
            await c.query(
              "DELETE FROM message_pins WHERE message_id=$2 AND $1::text IS NOT NULL",
              [uid, mid],
            );
          return { ok: true };
        }),
    });
  app.post("/api/chat/presence", async (request) => {
    const { connectionId, state } = z
        .object({ connectionId: uuid, state: z.enum(["online", "away"]) })
        .parse(request.body),
      uid = actor(request);
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query(
        `INSERT INTO presence_connections(id,user_id,state,heartbeat_at,session_id) VALUES($1,$2,$3,now(),$4) ON CONFLICT(id) DO UPDATE SET state=EXCLUDED.state,heartbeat_at=now() WHERE presence_connections.user_id=$2 AND presence_connections.session_id=$4`,
        [connectionId, uid, state, sessionId(request)],
      );
      await c.query(
        `INSERT INTO user_presence(user_id,last_seen_at) VALUES($1,now()) ON CONFLICT(user_id) DO UPDATE SET last_seen_at=now() WHERE $2='online'`,
        [uid, state],
      );
      await c.query(
        "DELETE FROM presence_connections WHERE heartbeat_at<now()-interval '1 day'",
      );
      await c.query("COMMIT");
      return { ok: true };
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
  });
  app.delete<{ Params: { id: string } }>(
    "/api/chat/presence/:id",
    async (request) => {
      await pool.query(
        "DELETE FROM presence_connections WHERE id=$1 AND user_id=$2",
        [uuid.parse(request.params.id), actor(request)],
      );
      return { ok: true };
    },
  );
}

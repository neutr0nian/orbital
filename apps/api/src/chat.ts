import { pool, runTransaction } from "@teamspace/db";
import {
  chatDocumentText,
  chatMentions,
  parseChatDocument,
} from "@teamspace/shared";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { PoolClient, QueryResultRow } from "pg";
import type { WebSocket } from "ws";
import { z, ZodError } from "zod";
import { assertGuestAccess } from "./access.js";
import { orbExecution } from "./agent/execution.js";
import { auth } from "./auth.js";
import { betaAudience, canContact } from "./beta.js";
import { messageSelect, registerChatTools } from "./chat-tools.js";
import { claimImageReferences, ContentError } from "./content-images.js";
import { createNotification } from "./notifications.js";

class AccessError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const uuid = z.string().uuid();
const emailInput = z.object({
  email: z
    .email()
    .max(254)
    .transform((s) => s.toLowerCase()),
});
const teamInput = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).default(""),
});
const roleInput = z.object({ role: z.enum(["admin", "member"]) });
const actor = new WeakMap<FastifyRequest, string>();
const actorSession = new WeakMap<FastifyRequest, string>();
type Team = QueryResultRow & {
  id: string;
  name: string;
  description: string;
  created_by: string;
  role: "admin" | "member";
};
type Conversation = QueryResultRow & {
  id: string;
  kind: string;
  team_id: string | null;
};
const transaction = <T>(work: (client: PoolClient) => Promise<T>) =>
  runTransaction(pool, work);
async function teamAccess(
  c: PoolClient,
  id: string,
  uid: string,
  admin = false,
) {
  // All membership changes and sends lock the same Team row, serializing policy checks.
  await c.query("SELECT id FROM teams WHERE id=$1 FOR UPDATE", [id]);
  const result = await c.query<Team>(
    "SELECT t.*, tm.role FROM teams t JOIN team_members tm ON tm.team_id=t.id WHERE t.id=$1 AND tm.user_id=$2",
    [id, uid],
  );
  const team = result.rows[0];
  if (!team) throw new AccessError(404, "Team not found.");
  if (admin && team.role !== "admin")
    throw new AccessError(403, "Only Team admins can do this.");
  return team;
}
async function conversationAccess(c: PoolClient, id: string, uid: string) {
  const row = (
    await c.query<Conversation>("SELECT * FROM conversations WHERE id=$1", [id])
  ).rows[0];
  if (!row) throw new AccessError(404, "Conversation not found.");
  if (row.kind === "team" && row.team_id) await teamAccess(c, row.team_id, uid);
  else if (
    row.kind !== "direct" ||
    !(
      await c.query(
        "SELECT 1 FROM conversation_members WHERE conversation_id=$1 AND user_id=$2",
        [id, uid],
      )
    ).rowCount
  )
    throw new AccessError(404, "Conversation not found.");
  return row;
}
async function recipients(c: PoolClient, conversation: Conversation) {
  const result = conversation.team_id
    ? await c.query("SELECT user_id FROM team_members WHERE team_id=$1", [
        conversation.team_id,
      ])
    : await c.query(
        "SELECT user_id FROM conversation_members WHERE conversation_id=$1",
        [conversation.id],
      );
  return result.rows.map((r) => r.user_id as string);
}
async function requireOtherUser(c: PoolClient, email: string, uid: string) {
  const person = (
    await c.query(
      `SELECT id, name FROM "user" WHERE id <> 'orbital-assistant' AND lower(email)=$1`,
      [email],
    )
  ).rows[0];
  if (!person || !(await canContact(uid, person.id, c)))
    throw new AccessError(404, "No registered user has that email.");
  if (person.id === uid) throw new AccessError(400, "Choose another user.");
  return person as { id: string; name: string };
}
export async function chatRoutes(
  app: FastifyInstance,
  options: {
    onMembershipChange?: () => Promise<void>;
    onPublisher?: (publish: (users: string[]) => Promise<void>) => void;
    onAgentMention?: (
      uid: string,
      cookie: string,
      conversationId: string,
      messageId: string,
    ) => Promise<void>;
    onNotificationsChange?: (users: string[]) => Promise<void>;
  } = {},
) {
  const sockets = new Map<WebSocket, { uid: string; headers: Headers }>();
  async function publish(users: string[]) {
    await options.onNotificationsChange?.(users);
    const targets = new Set(users);
    await Promise.all(
      [...sockets]
        .filter(([, info]) => targets.has(info.uid))
        .map(async ([socket, info]) => {
          try {
            const session = await auth.api.getSession({
              headers: info.headers,
            });
            if (!session || session.user.id !== info.uid) {
              socket.close(1008, "Session expired");
              return;
            }
            await assertGuestAccess(info.uid);
            if (socket.readyState === 1)
              socket.send(JSON.stringify({ type: "chat:changed" }));
          } catch {
            socket.close(1011, "Session check failed");
          }
        }),
    );
  }
  const accessTimer = setInterval(() => {
    for (const [socket, info] of sockets)
      void assertGuestAccess(info.uid).catch(() =>
        socket.close(1008, "Guest access ended"),
      );
  }, 15000);
  accessTimer.unref();
  options.onPublisher?.(publish);
  app.addHook("onClose", async () => {
    clearInterval(accessTimer);
    for (const socket of sockets.keys()) socket.close();
    sockets.clear();
  });
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ContentError)
      return reply.code(error.status).send({ error: error.message });
    if (error instanceof ZodError)
      return reply.code(400).send({ error: "Check the supplied fields." });
    if (error instanceof AccessError)
      return reply.code(error.status).send({ error: error.message });
    request.log.error(error);
    return reply.code(500).send({ error: "Unable to complete this request." });
  });
  app.addHook("preHandler", async (request, reply) => {
    if (
      request.method !== "GET" &&
      request.headers.origin !==
        (process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173")
    )
      return reply.code(403).send({ error: "Origin not allowed." });
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(request.headers),
    });
    if (!session) return reply.code(401).send({ error: "Unauthorized" });
    actor.set(request, session.user.id);
    actorSession.set(request, session.session.id);
  });
  registerChatTools(
    app,
    (request) => actor.get(request)!,
    conversationAccess,
    (request) => actorSession.get(request)!,
  );
  app.get("/api/chat/events", { websocket: true }, (socket, request) => {
    socket.on("error", (error) => request.log.warn(error));
    if (
      request.headers.origin !==
      (process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173")
    )
      return socket.close(1008, "Origin not allowed");
    sockets.set(socket, {
      uid: actor.get(request)!,
      headers: fromNodeHeaders(request.headers),
    });
    socket.on("close", () => sockets.delete(socket));
    socket.send(JSON.stringify({ type: "connected" }));
  });
  app.get<{ Querystring: { q?: string } }>(
    "/api/chat/users",
    async (request) => {
      const q = z
        .string()
        .trim()
        .max(254)
        .parse(request.query.q ?? "")
        .toLowerCase();
      if (!q) return [];
      const prefix = q.replace(/[\\%_]/g, "\\$&") + "%";
      const result = await pool.query(
        `SELECT u.id,u.name,u.email,u.image FROM "user" u WHERE u.id<>$1 AND u.id<>'orbital-assistant' AND ${betaAudience} AND (lower(email) LIKE $2 OR lower(name) LIKE $2) ORDER BY lower(email),id LIMIT 8`,
        [actor.get(request)!, prefix],
      );
      return result.rows;
    },
  );
  app.get("/api/chat/conversations", async (request) => {
    const uid = actor.get(request)!;
    const result = await pool.query(
      `SELECT c.id,
      (SELECT count(DISTINCT e.message_id)::int FROM notification_recipients nr
       JOIN notification_events e ON e.id=nr.event_id
       JOIN messages unread_message ON unread_message.id=e.message_id AND unread_message.conversation_id=c.id
       WHERE nr.user_id=$1 AND nr.read_at IS NULL AND e.kind='message.created'
       AND e.conversation_id=c.id AND unread_message.author_id<>$1) AS "unreadCount",
       EXISTS(SELECT 1 FROM conversation_favorites favorite WHERE favorite.conversation_id=c.id AND favorite.user_id=$1) AS favorite, c.kind, c.team_id AS "teamId", other.email AS email, other.image AS image, other.id AS "userId", up.last_seen_at AS "lastSeenAt", CASE WHEN EXISTS(SELECT 1 FROM presence_connections pc JOIN session ps ON ps.id=pc.session_id AND ps.expires_at>now() WHERE pc.user_id=other.id AND pc.state='online' AND pc.heartbeat_at>now()-interval '75 seconds') THEN 'online' WHEN EXISTS(SELECT 1 FROM presence_connections pc JOIN session ps ON ps.id=pc.session_id AND ps.expires_at>now() WHERE pc.user_id=other.id AND pc.heartbeat_at>now()-interval '75 seconds') THEN 'away' ELSE 'offline' END AS presence, COALESCE(t.name, other.name) AS name,
   COALESCE(tm.role, 'participant') AS role, COALESCE(activity.created_at,c.created_at) AS "lastActivity"
   FROM conversations c
   LEFT JOIN teams t ON t.id=c.team_id
   LEFT JOIN team_members tm ON tm.team_id=t.id AND tm.user_id=$1
   LEFT JOIN conversation_members cm ON cm.conversation_id=c.id AND cm.user_id=$1
   LEFT JOIN conversation_members partner ON partner.conversation_id=c.id AND partner.user_id<>$1
   LEFT JOIN "user" other ON other.id=partner.user_id
   LEFT JOIN user_presence up ON up.user_id=other.id
   LEFT JOIN LATERAL (SELECT m.created_at FROM messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) activity ON true
   WHERE (c.kind='team' AND tm.user_id IS NOT NULL) OR (c.kind='direct' AND cm.user_id IS NOT NULL)
   ORDER BY COALESCE(activity.created_at,c.created_at) DESC, c.id`,
      [uid],
    );
    return result.rows;
  });
  app.post("/api/chat/direct", async (request) => {
    const uid = actor.get(request)!;
    const { email } = emailInput.parse(request.body);
    const data = await transaction(async (c) => {
      const other = await requireOtherUser(c, email, uid);
      const key = JSON.stringify([uid, other.id].sort());
      const row = (
        await c.query<Conversation>(
          `INSERT INTO conversations (kind, direct_key) VALUES ('direct',$1)
    ON CONFLICT (direct_key) DO UPDATE SET direct_key=EXCLUDED.direct_key RETURNING *`,
          [key],
        )
      ).rows[0];
      await c.query(
        "INSERT INTO conversation_members (conversation_id,user_id) VALUES ($1,$2),($1,$3) ON CONFLICT DO NOTHING",
        [row.id, uid, other.id],
      );
      return { id: row.id, users: [uid, other.id] };
    });
    await publish(data.users);
    return { id: data.id };
  });
  app.post("/api/chat/teams", async (request) => {
    const uid = actor.get(request)!;
    const input = teamInput.parse(request.body);
    const data = await transaction(async (c) => {
      const team = (
        await c.query(
          "INSERT INTO teams (name,description,created_by) VALUES ($1,$2,$3) RETURNING id",
          [input.name, input.description, uid],
        )
      ).rows[0];
      await c.query(
        "INSERT INTO team_members (team_id,user_id,role) VALUES ($1,$2,'admin')",
        [team.id, uid],
      );
      const conversation = (
        await c.query(
          "INSERT INTO conversations (kind,team_id) VALUES ('team',$1) RETURNING id",
          [team.id],
        )
      ).rows[0];
      return { id: conversation.id, teamId: team.id };
    });
    await publish([uid]);
    return data;
  });
  app.get<{ Params: { id: string } }>(
    "/api/chat/teams/:id",
    async (request) => {
      const id = uuid.parse(request.params.id),
        uid = actor.get(request)!;
      return transaction(async (c) => {
        const team = await teamAccess(c, id, uid);
        const members = (
          await c.query(
            'SELECT u.id, u.name, u.email, u.image, tm.role, tm.joined_at AS "joinedAt" FROM team_members tm JOIN "user" u ON u.id=tm.user_id WHERE tm.team_id=$1 ORDER BY tm.joined_at,u.id',
            [id],
          )
        ).rows;
        return {
          id: team.id,
          name: team.name,
          description: team.description,
          role: team.role,
          members,
        };
      });
    },
  );
  app.patch<{ Params: { id: string } }>(
    "/api/chat/teams/:id",
    async (request) => {
      const id = uuid.parse(request.params.id),
        uid = actor.get(request)!,
        input = teamInput.parse(request.body);
      const users = await transaction(async (c) => {
        await teamAccess(c, id, uid, true);
        await c.query(
          "UPDATE teams SET name=$2,description=$3,updated_at=now() WHERE id=$1",
          [id, input.name, input.description],
        );
        return (
          await c.query("SELECT user_id FROM team_members WHERE team_id=$1", [
            id,
          ])
        ).rows.map((r) => r.user_id);
      });
      await options.onMembershipChange?.();
      await publish(users);
      return { ok: true };
    },
  );
  app.delete<{ Params: { id: string } }>(
    "/api/chat/teams/:id",
    async (request) => {
      const id = uuid.parse(request.params.id),
        uid = actor.get(request)!;
      const users = await transaction(async (c) => {
        await teamAccess(c, id, uid, true);
        const users = (
          await c.query("SELECT user_id FROM team_members WHERE team_id=$1", [
            id,
          ])
        ).rows.map((r) => r.user_id);
        await c.query("DELETE FROM teams WHERE id=$1", [id]);
        return users;
      });
      await options.onMembershipChange?.();
      await publish(users);
      return { ok: true };
    },
  );
  app.post<{ Params: { id: string } }>(
    "/api/chat/teams/:id/members",
    async (request) => {
      const id = uuid.parse(request.params.id),
        uid = actor.get(request)!,
        { email } = emailInput.parse(request.body);
      const users = await transaction(async (c) => {
        await teamAccess(c, id, uid, true);
        const other = await requireOtherUser(c, email, uid);
        const inserted = await c.query(
          "INSERT INTO team_members (team_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING user_id",
          [id, other.id],
        );
        if (!inserted.rowCount)
          throw new AccessError(409, "This user is already a member.");
        return (
          await c.query("SELECT user_id FROM team_members WHERE team_id=$1", [
            id,
          ])
        ).rows.map((r) => r.user_id);
      });
      await options.onMembershipChange?.();
      await publish(users);
      return { ok: true };
    },
  );
  async function changeMember(
    request: FastifyRequest<{ Params: { id: string; userId: string } }>,
    remove: boolean,
  ) {
    const id = uuid.parse(request.params.id),
      target = z.string().min(1).max(128).parse(request.params.userId),
      uid = actor.get(request)!;
    const role = remove ? undefined : roleInput.parse(request.body).role;
    const users = await transaction(async (c) => {
      const team = await teamAccess(c, id, uid);
      if (!(remove && target === uid) && team.role !== "admin")
        throw new AccessError(403, "Only Team admins can manage members.");
      const member = (
        await c.query(
          "SELECT role FROM team_members WHERE team_id=$1 AND user_id=$2",
          [id, target],
        )
      ).rows[0];
      if (!member) throw new AccessError(404, "Member not found.");
      if (member.role === "admin" && (remove || role !== "admin")) {
        const count = (
          await c.query(
            "SELECT count(*)::int AS count FROM team_members WHERE team_id=$1 AND role='admin'",
            [id],
          )
        ).rows[0].count;
        if (count <= 1)
          throw new AccessError(
            409,
            "Add another admin before removing or demoting the last admin.",
          );
      }
      const users = (
        await c.query("SELECT user_id FROM team_members WHERE team_id=$1", [id])
      ).rows.map((r) => r.user_id);
      if (remove)
        await c.query(
          "DELETE FROM team_members WHERE team_id=$1 AND user_id=$2",
          [id, target],
        );
      else
        await c.query(
          "UPDATE team_members SET role=$3 WHERE team_id=$1 AND user_id=$2",
          [id, target, role],
        );
      return users;
    });
    await options.onMembershipChange?.();
    await publish(users);
    return { ok: true };
  }
  app.patch<{ Params: { id: string; userId: string } }>(
    "/api/chat/teams/:id/members/:userId",
    (request) => changeMember(request, false),
  );
  app.delete<{ Params: { id: string; userId: string } }>(
    "/api/chat/teams/:id/members/:userId",
    (request) => changeMember(request, true),
  );
  app.get<{
    Params: { id: string };
    Querystring: { before?: string; thread?: string; timeline?: string };
  }>("/api/chat/conversations/:id/messages", async (request) => {
    const id = uuid.parse(request.params.id),
      uid = actor.get(request)!,
      before = request.query.before ? uuid.parse(request.query.before) : null,
      thread = request.query.thread ? uuid.parse(request.query.thread) : null;
    const timeline =
      !thread &&
      z.enum(["0", "1"]).parse(request.query.timeline ?? "0") === "1";
    return transaction(async (c) => {
      await conversationAccess(c, id, uid);
      if (
        thread &&
        !(
          await c.query(
            "SELECT id FROM messages WHERE id=$1 AND conversation_id=$2 AND parent_message_id IS NULL",
            [thread, id],
          )
        ).rowCount
      )
        throw new AccessError(404, "Thread not found.");
      let cursor: { created_at: string; id: string } | undefined;
      if (before) {
        cursor = (
          await c.query(
            "SELECT id,created_at::text AS created_at FROM messages WHERE id=$1 AND conversation_id=$2 AND ($4::boolean OR parent_message_id IS NOT DISTINCT FROM $3::uuid)",
            [before, id, thread, timeline],
          )
        ).rows[0];
        if (!cursor) throw new AccessError(400, "Invalid message cursor.");
      }
      const rows = (
        await c.query(
          `SELECT ${messageSelect} FROM messages m JOIN "user" u ON u.id=m.author_id WHERE m.conversation_id=$1 AND ($4::boolean OR m.parent_message_id IS NOT DISTINCT FROM $2::uuid) ${cursor ? "AND (m.created_at,m.id)<($5,$6)" : ""} ORDER BY m.created_at DESC,m.id DESC LIMIT 51`,
          cursor
            ? [id, thread, uid, timeline, cursor.created_at, cursor.id]
            : [id, thread, uid, timeline],
        )
      ).rows;
      return {
        messages: rows.slice(0, 50).reverse(),
        hasMore: rows.length > 50,
      };
    });
  });
  app.post<{ Params: { id: string } }>(
    "/api/chat/conversations/:id/messages",
    async (request) => {
      const id = uuid.parse(request.params.id),
        uid = actor.get(request)!;
      const input = z
        .object({
          body: z.string().trim().min(1).max(10000),
          clientId: uuid,
          parentMessageId: uuid.nullable().optional(),
          content: z.unknown().optional(),
        })
        .parse(request.body);
      let content = null;
      if (input.content != null) {
        try {
          content = parseChatDocument(input.content);
        } catch (error) {
          throw new AccessError(
            400,
            error instanceof Error
              ? error.message
              : "Invalid message formatting.",
          );
        }
      }
      let body = content ? chatDocumentText(content).trim() : input.body;
      const result = await transaction(async (c) => {
        const conversation = await conversationAccess(c, id, uid);
        await claimImageReferences(c, uid, content, { conversationId: id });
        const participants = await recipients(c, conversation);
        const tagged = new Set<string>();
        if (content) {
          const nodes = chatMentions(content);
          const names = nodes.length
            ? (
                await c.query(
                  'SELECT id,name FROM "user" WHERE id=ANY($1::text[])',
                  [participants],
                )
              ).rows
            : [];
          for (const node of nodes) {
            if (node.attrs?.id === "orbital") {
              node.attrs.label = "Orb";
              continue;
            }
            if (node.attrs?.id === "team") {
              if (conversation.kind !== "team")
                throw new AccessError(
                  400,
                  "@team is only available in Team chats.",
                );
              node.attrs.label = "team";
              participants.forEach((uid) => tagged.add(uid));
            } else {
              const person = names.find(
                (person) => person.id === node.attrs?.id,
              );
              if (!person)
                throw new AccessError(
                  400,
                  "You can only mention current conversation participants.",
                );
              node.attrs = { id: person.id, label: person.name.slice(0, 100) };
              tagged.add(person.id);
            }
          }
          body = chatDocumentText(content).trim();
          if (body.length > 10000)
            throw new AccessError(400, "Message is too long.");
        }
        const parent = input.parentMessageId ?? null;
        if (
          parent &&
          !(
            await c.query(
              "SELECT id FROM messages WHERE id=$1 AND conversation_id=$2 AND parent_message_id IS NULL",
              [parent, id],
            )
          ).rowCount
        )
          throw new AccessError(404, "Thread not found.");
        const row = (
          await c.query(
            `INSERT INTO messages (conversation_id,author_id,client_id,body,parent_message_id,content,assistant_action_id) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (author_id,client_id) DO NOTHING RETURNING id`,
            [
              id,
              uid,
              input.clientId,
              body,
              parent,
              content ? JSON.stringify(content) : null,
              orbExecution.getStore()?.actorUserId === uid
                ? orbExecution.getStore()!.actionId
                : null,
            ],
          )
        ).rows[0];
        if (!row) {
          const existing = (
            await c.query(
              "SELECT id,conversation_id,body,parent_message_id,content FROM messages WHERE author_id=$1 AND client_id=$2",
              [uid, input.clientId],
            )
          ).rows[0];
          if (
            existing.conversation_id !== id ||
            existing.body !== body ||
            JSON.stringify(
              existing.content ? parseChatDocument(existing.content) : null,
            ) !== JSON.stringify(content) ||
            existing.parent_message_id !== parent
          )
            throw new AccessError(
              409,
              "Message retry conflicts with the original request.",
            );
          return { id: existing.id, users: await recipients(c, conversation) };
        }
        for (const target of tagged)
          await c.query(
            "INSERT INTO mentions(message_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
            [row.id, target],
          );
        const users = participants;
        await createNotification(c, {
          key: `message.created:${row.id}`,
          kind: "message.created",
          actorId: uid,
          resourceType: "message",
          resourceId: row.id,
          conversationId: id,
          messageId: row.id,
          recipients: users,
        });
        return { id: row.id, users };
      });
      await publish(result.users);
      if (
        (content &&
          chatMentions(content).some((node) => node.attrs?.id === "orbital")) ||
        /(^|\s)@Orb(?:ital)?\b/i.test(body)
      ) {
        void options
          .onAgentMention?.(uid, request.headers.cookie ?? "", id, result.id)
          .catch(() => {});
      }
      return { id: result.id };
    },
  );
}

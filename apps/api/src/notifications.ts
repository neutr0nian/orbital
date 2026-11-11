import { pool } from "@teamspace/db";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { PoolClient } from "pg";
import type { WebSocket } from "ws";
import { z, ZodError } from "zod";
import { assertGuestAccess } from "./access.js";
import { auth } from "./auth.js";

// Call inside the source action's transaction. Extend this union as event types ship.
export async function createNotification(
  c: PoolClient,
  event: {
    key: string;
    kind:
      | "message.created"
      | "call.invited"
      | "call.scheduled"
      | "call.reminder"
      | "call.missed"
      | "call.cancelled";
    actorId: string;
    resourceType: "message" | "call";
    resourceId: string;
    conversationId: string | null;
    messageId: string | null;
    recipients: string[];
    includeActor?: boolean;
  },
) {
  const result = await c.query(
    `INSERT INTO notification_events
    (event_key,kind,actor_id,resource_type,resource_id,conversation_id,message_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (event_key) DO NOTHING RETURNING id`,
    [
      event.key,
      event.kind,
      event.actorId,
      event.resourceType,
      event.resourceId,
      event.conversationId,
      event.messageId,
    ],
  );
  if (!result.rows.length) return;
  await c.query(
    `INSERT INTO notification_recipients (event_id,user_id)
    SELECT $1,uid FROM unnest($2::text[]) AS uid WHERE ($4::boolean OR uid<>$3)
    ON CONFLICT DO NOTHING`,
    [
      result.rows[0].id,
      [...new Set(event.recipients)],
      event.actorId,
      event.includeActor ?? false,
    ],
  );
}
// Fail closed: each future kind must supply its own live access check and presenter.
const accessible = `FROM notification_recipients nr
  JOIN notification_events e ON e.id=nr.event_id
  LEFT JOIN conversations c ON c.id=e.conversation_id
  LEFT JOIN messages m ON m.id=e.message_id AND m.conversation_id=c.id
  LEFT JOIN "user" actor ON actor.id=e.actor_id
  LEFT JOIN teams t ON t.id=c.team_id
  LEFT JOIN calls vc ON e.resource_type='call' AND vc.id::text=e.resource_id
  WHERE nr.user_id=$1 AND (
    (e.kind='message.created' AND m.id IS NOT NULL AND (
      (c.kind='direct' AND EXISTS(SELECT 1 FROM conversation_members cm WHERE cm.conversation_id=c.id AND cm.user_id=$1)) OR
      (c.kind='team' AND EXISTS(SELECT 1 FROM team_members tm WHERE tm.team_id=c.team_id AND tm.user_id=$1)))) OR
    (e.kind IN ('call.invited','call.scheduled','call.reminder','call.missed','call.cancelled') AND EXISTS(SELECT 1 FROM call_participants cp WHERE cp.call_id=vc.id AND cp.user_id=$1 AND (cp.source='invited' OR vc.conversation_id IS NULL OR (c.kind='direct' AND EXISTS(SELECT 1 FROM conversation_members cm WHERE cm.conversation_id=c.id AND cm.user_id=$1)) OR (c.kind='team' AND EXISTS(SELECT 1 FROM team_members tm WHERE tm.team_id=c.team_id AND tm.user_id=$1)))))
  )`;
const idSchema = z.string().uuid();
export function createNotificationsService() {
  const sockets = new Map<
    WebSocket,
    { uid: string; sessionId: string; headers: Headers }
  >();
  async function valid(
    socket: WebSocket,
    info: { uid: string; headers: Headers },
  ) {
    try {
      const session = await auth.api.getSession({ headers: info.headers });
      if (session?.user.id === info.uid) {
        await assertGuestAccess(info.uid);
        return true;
      }
    } catch {
      /* Close on failed session validation. */
    }
    socket.close(1008, "Session expired");
    return false;
  }
  async function publish(users: string[]) {
    const targets = new Set(users);
    await Promise.all(
      [...sockets]
        .filter(([, info]) => targets.has(info.uid))
        .map(async ([socket, info]) => {
          if ((await valid(socket, info)) && socket.readyState === 1)
            socket.send(JSON.stringify({ type: "notifications:changed" }));
        }),
    );
  }
  function revokeSession(id: string) {
    for (const [socket, info] of sockets)
      if (info.sessionId === id) socket.close(1008, "Signed out");
  }
  async function routes(app: FastifyInstance) {
    const actors = new WeakMap<
      FastifyRequest,
      { uid: string; sessionId: string }
    >();
    app.setErrorHandler((error, request, reply) => {
      if (error instanceof ZodError)
        return reply.code(400).send({ error: "Check the supplied fields." });
      request.log.error(error);
      return reply.code(500).send({ error: "Unable to load notifications." });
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
      actors.set(request, {
        uid: session.user.id,
        sessionId: session.session.id,
      });
    });
    app.get(
      "/api/notifications/events",
      { websocket: true },
      (socket, request) => {
        socket.on("error", (error) => request.log.warn(error));
        if (
          request.headers.origin !==
          (process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173")
        )
          return socket.close(1008, "Origin not allowed");
        const actor = actors.get(request)!;
        sockets.set(socket, {
          ...actor,
          headers: fromNodeHeaders(request.headers),
        });
        socket.on("close", () => sockets.delete(socket));
        socket.send(JSON.stringify({ type: "notifications:changed" }));
      },
    );
    const heartbeat = setInterval(() => {
      for (const [socket, info] of sockets)
        void valid(socket, info).then((ok) => {
          if (ok && socket.readyState === 1) socket.ping();
        });
    }, 15000);
    heartbeat.unref();
    app.addHook("onClose", async () => {
      clearInterval(heartbeat);
      for (const socket of sockets.keys()) socket.close();
      sockets.clear();
    });
    app.get<{ Querystring: { before?: string; unread?: string } }>(
      "/api/notifications",
      async (request, reply) => {
        const uid = actors.get(request)!.uid;
        const before = request.query.before
          ? idSchema.parse(request.query.before)
          : null;
        const unreadOnly =
          z.enum(["0", "1"]).parse(request.query.unread ?? "0") === "1";
        // One SQL snapshot keeps unread count and result page consistent.
        const result = await pool.query(
          `WITH available AS (
        SELECT e.id,e.created_at AS "createdAt",e.kind,vc.id AS "callId",vc.title AS "callTitle",vc.starts_at AS "callStartsAt",e.conversation_id AS "conversationId",e.message_id AS "messageId",m.parent_message_id AS "parentMessageId",EXISTS(SELECT 1 FROM mentions mention WHERE mention.message_id=m.id AND mention.user_id=$1) AS mentioned,nr.read_at AS "readAt",
          COALESCE(actor.name,'Former teammate') AS "actorName",actor.image AS "actorImage", t.name AS "teamName",CASE WHEN e.resource_type='call' THEN vc.title || CASE WHEN vc.starts_at IS NOT NULL THEN ' · Scheduled call' ELSE ' · Voice call' END WHEN m.assistant_turn_id IS NOT NULL THEN 'Orb replied. Open the thread to verify current access.' ELSE left(m.body,160) END AS preview
        ${accessible}
      ), visible AS (SELECT * FROM available WHERE NOT $3::boolean OR "readAt" IS NULL), page AS (SELECT * FROM visible WHERE ($2::uuid IS NULL OR ("createdAt",id) < (SELECT "createdAt",id FROM available WHERE id=$2)) ORDER BY "createdAt" DESC,id DESC LIMIT 31)
      SELECT COALESCE((SELECT json_agg(page ORDER BY "createdAt" DESC,id DESC) FROM page),'[]'::json) AS items,
        (SELECT count(*)::int FROM available WHERE "readAt" IS NULL) AS "unreadCount"`,
          [uid, before, unreadOnly],
        );
        reply.header("Cache-Control", "no-store");
        const data = result.rows[0];
        const hasMore = data.items.length > 30;
        const items = data.items.slice(0, 30);
        return {
          items,
          unreadCount: data.unreadCount,
          nextCursor: hasMore ? items[items.length - 1].id : null,
        };
      },
    );
    app.post("/api/notifications/messages/read", async (request) => {
      const { messageIds } = z
        .object({ messageIds: z.array(idSchema).min(1).max(100) })
        .parse(request.body);
      const uid = actors.get(request)!.uid;
      const result = await pool.query(
        `UPDATE notification_recipients SET read_at=now()
         WHERE user_id=$1 AND read_at IS NULL AND event_id IN
         (SELECT e.id ${accessible} AND e.kind='message.created' AND e.message_id=ANY($2::uuid[]))
         RETURNING event_id`,
        [uid, [...new Set(messageIds)]],
      );
      if (result.rowCount) await publish([uid]);
      return { ok: true };
    });
    app.post<{ Params: { id: string } }>(
      "/api/notifications/:id/read",
      async (request, reply) => {
        const id = idSchema.parse(request.params.id),
          uid = actors.get(request)!.uid;
        const result = await pool.query(
          `UPDATE notification_recipients SET read_at=COALESCE(read_at,now())
        WHERE user_id=$1 AND event_id=$2 AND event_id IN (SELECT e.id ${accessible}) RETURNING event_id`,
          [uid, id],
        );
        if (!result.rowCount)
          return reply.code(404).send({ error: "Notification not found." });
        await publish([uid]);
        return { ok: true };
      },
    );
    app.post("/api/notifications/read-all", async (request, reply) => {
      // The visible first item is a watermark: messages arriving after it stay unread.
      const { through } = z.object({ through: idSchema }).parse(request.body);
      const uid = actors.get(request)!.uid;
      const result = await pool.query(
        `WITH visible AS (SELECT e.id,e.created_at ${accessible}), boundary AS (SELECT * FROM visible WHERE id=$2)
        UPDATE notification_recipients SET read_at=COALESCE(read_at,now()) WHERE user_id=$1
        AND event_id IN (SELECT v.id FROM visible v,boundary b WHERE (v.created_at,v.id)<=(b.created_at,b.id)) RETURNING event_id`,
        [uid, through],
      );
      if (!result.rowCount)
        return reply.code(404).send({ error: "Notification not found." });
      await publish([uid]);
      return { ok: true };
    });
  }
  return { routes, publish, revokeSession };
}

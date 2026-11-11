import { pool, runTransaction } from "@teamspace/db";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  AccessToken,
  RoomServiceClient,
  TrackSource,
  WebhookReceiver,
} from "livekit-server-sdk";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z, ZodError } from "zod";
import { auth } from "./auth.js";
import { canCallTogether, canContact } from "./beta.js";
import { createNotification } from "./notifications.js";
const uuid = z.string().uuid();
class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const configured = () =>
  !!(
    process.env.LIVEKIT_URL &&
    process.env.LIVEKIT_API_KEY &&
    process.env.LIVEKIT_API_SECRET
  );
const service = () =>
  new RoomServiceClient(
    (process.env.LIVEKIT_INTERNAL_URL ?? process.env.LIVEKIT_URL!).replace(
      /^ws/,
      "http",
    ),
    process.env.LIVEKIT_API_KEY,
    process.env.LIVEKIT_API_SECRET,
  );
const roomName = (id: string) => `orbital-${id}`;
const tx = <T>(work: (client: PoolClient) => Promise<T>) =>
  runTransaction(pool, work);
const allowed = `EXISTS(SELECT 1 FROM call_participants cp WHERE cp.call_id=vc.id AND cp.user_id=$1 AND (cp.source='invited' OR vc.conversation_id IS NULL OR EXISTS(SELECT 1 FROM conversations chat WHERE chat.id=vc.conversation_id AND ((chat.kind='team' AND EXISTS(SELECT 1 FROM team_members tm WHERE tm.team_id=chat.team_id AND tm.user_id=$1)) OR (chat.kind='direct' AND EXISTS(SELECT 1 FROM conversation_members cm WHERE cm.conversation_id=chat.id AND cm.user_id=$1))))))`;
export const callAccessSql = allowed;
async function get(c: PoolClient, id: string, uid: string, lock = true) {
  const r = await c.query(
    `SELECT vc.* FROM calls vc WHERE vc.id=$2 AND ${allowed} ${lock ? "FOR UPDATE OF vc" : ""}`,
    [uid, id],
  );
  if (!r.rowCount) throw new Failure(404, "Call not found.");
  return r.rows[0];
}
async function notify(
  c: PoolClient,
  call: { id: string; created_by: string; conversation_id: string | null },
  kind:
    | "call.invited"
    | "call.scheduled"
    | "call.reminder"
    | "call.missed"
    | "call.cancelled",
  recipients: string[],
  key: string = kind,
  actorId: string = call.created_by,
) {
  await createNotification(c, {
    key: `${key}:${call.id}`,
    kind,
    actorId,
    resourceType: "call",
    resourceId: call.id,
    conversationId: call.conversation_id,
    messageId: null,
    recipients,
    includeActor: kind === "call.reminder",
  });
}
async function people(c: PoolClient, id: string) {
  return (
    await c.query("SELECT user_id FROM call_participants WHERE call_id=$1", [
      id,
    ])
  ).rows.map((r) => r.user_id as string);
}
export function createCallsService(
  onChange: (uids: string[]) => Promise<void>,
) {
  let ticking = false;
  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      const failedMediaChecks = new Set<string>();
      // Reconcile against authoritative media presence, including missed webhooks.
      if (configured()) {
        const live = (
          await pool.query(
            "SELECT id,status FROM calls WHERE status IN ('ringing','active') OR (status IN ('ended','cancelled') AND ended_at>now()-interval '2 minutes')",
          )
        ).rows;
        for (const call of live) {
          try {
            const rooms = await service().listRooms([roomName(call.id)]);
            const actual = rooms.length
              ? await service().listParticipants(roomName(call.id))
              : [];
            if (["ended", "cancelled"].includes(call.status)) {
              if (actual.length) await service().deleteRoom(roomName(call.id));
              continue;
            }
            const roster = (
              await pool.query(
                "SELECT user_id,connection_id,state FROM call_participants WHERE call_id=$1",
                [call.id],
              )
            ).rows;
            for (const p of actual) {
              const [userId, connectionId] = p.identity.split(":");
              const permitted = await tx(async (c) => {
                try {
                  await get(c, call.id, userId, false);
                  return true;
                } catch {
                  return false;
                }
              });
              const row = roster.find(
                (r) =>
                  r.user_id === userId &&
                  r.connection_id === connectionId &&
                  ["connecting", "joined"].includes(r.state),
              );
              if (!permitted || !row)
                await service().removeParticipant(
                  roomName(call.id),
                  p.identity,
                );
              else {
                try {
                  await joined(call.id, userId, connectionId);
                } catch {
                  await departed(call.id, userId, connectionId);
                  await service().removeParticipant(
                    roomName(call.id),
                    p.identity,
                  );
                }
              }
            }
            for (const p of roster.filter(
              (r) =>
                r.state === "joined" &&
                !actual.some(
                  (a) => a.identity === `${r.user_id}:${r.connection_id}`,
                ),
            ))
              await departed(call.id, p.user_id, p.connection_id);
          } catch (error) {
            failedMediaChecks.add(
              call.id,
            ); /* Defer expiration rather than invent departures during a media outage. */
          }
        }
      }
      const targets = await tx(async (c) => {
        const users = new Set<string>();
        const reminders = await c.query(
          "SELECT * FROM calls WHERE status='scheduled' AND starts_at>now() AND starts_at<=now()+interval '10 minutes' FOR UPDATE SKIP LOCKED",
        );
        for (const call of reminders.rows) {
          if (
            (
              await c.query(
                "SELECT 1 FROM notification_events WHERE event_key=$1",
                [
                  `call.reminder:${new Date(call.starts_at).toISOString()}:${call.id}`,
                ],
              )
            ).rowCount
          )
            continue;
          const recipients = (
            await c.query(
              "SELECT user_id FROM call_participants WHERE call_id=$1 AND state NOT IN ('declined','missed')",
              [call.id],
            )
          ).rows.map((r) => r.user_id);
          await notify(
            c,
            call,
            "call.reminder",
            recipients,
            `call.reminder:${new Date(call.starts_at).toISOString()}`,
          );
          recipients.forEach((u) => users.add(u));
        }
        const live = await c.query(
          "SELECT * FROM calls WHERE status IN ('ringing','active','scheduled') FOR UPDATE SKIP LOCKED",
        );
        for (const call of live.rows) {
          if (failedMediaChecks.has(call.id)) continue;
          const latestInvite = (
            await c.query(
              "SELECT MAX(invited_at) latest FROM call_participants WHERE call_id=$1",
              [call.id],
            )
          ).rows[0].latest;
          const baseDeadline = call.starts_at
            ? new Date(call.starts_at).getTime() + 5 * 60000
            : new Date(call.created_at).getTime() + 60000;
          const deadline = Math.max(
            baseDeadline,
            new Date(latestInvite).getTime() + 60000,
          );
          if (Date.now() > deadline) {
            const missed = await c.query(
              "UPDATE call_participants SET state='missed' WHERE call_id=$1 AND state='invited' AND user_id<>$2 RETURNING user_id",
              [call.id, call.created_by],
            );
            if (missed.rowCount) {
              await notify(
                c,
                call,
                "call.missed",
                missed.rows.map((r) => r.user_id),
              );
              missed.rows.forEach((r) => users.add(r.user_id));
            }
            const answered = (
              await c.query(
                "SELECT 1 FROM call_participants WHERE call_id=$1 AND user_id<>$2 AND joined_at IS NOT NULL LIMIT 1",
                [call.id, call.created_by],
              )
            ).rowCount;
            const connected = (
              await c.query(
                "SELECT 1 FROM call_participants WHERE call_id=$1 AND state IN ('joined','connecting') LIMIT 1",
                [call.id],
              )
            ).rowCount;
            if (!answered || !connected) {
              await c.query(
                "UPDATE calls SET status='ended',ended_at=now(),revision=revision+1 WHERE id=$1",
                [call.id],
              );
              await c.query(
                "UPDATE call_participants SET state='left',left_at=now(),lease_at=NULL WHERE call_id=$1 AND state IN ('connecting','joined')",
                [call.id],
              );
              (await people(c, call.id)).forEach((u) => users.add(u));
            }
          }
          await c.query(
            "UPDATE call_participants SET state='left',left_at=now(),lease_at=NULL WHERE call_id=$1 AND state='connecting' AND lease_at<now()-interval '2 minutes'",
            [call.id],
          );
        }
        return [...users];
      });
      if (targets.length) await onChange(targets);
    } finally {
      ticking = false;
    }
  }
  async function joined(callId: string, uid: string, connectionId: string) {
    const targets = await tx(async (c) => {
      const call = await get(c, callId, uid);
      if (["ended", "cancelled"].includes(call.status))
        throw new Failure(409, "Call ended.");
      const r = await c.query(
        "UPDATE call_participants SET state='joined',joined_at=COALESCE(joined_at,now()),lease_at=now() WHERE call_id=$1 AND user_id=$2 AND connection_id=$3 AND state IN ('connecting','joined') AND EXISTS(SELECT 1 FROM session s WHERE s.id=call_participants.session_id AND s.expires_at>now()) RETURNING user_id",
        [callId, uid, connectionId],
      );
      if (!r.rowCount) throw new Failure(403, "Invitation no longer active.");
      await c.query("UPDATE calls SET status='active' WHERE id=$1", [callId]);
      return people(c, callId);
    });
    await onChange(targets);
  }
  async function departed(callId: string, uid: string, connectionId: string) {
    const targets = await tx(async (c) => {
      await c.query("SELECT id FROM calls WHERE id=$1 FOR UPDATE", [callId]);
      await c.query(
        "UPDATE call_participants SET state='left',left_at=now(),lease_at=NULL WHERE call_id=$1 AND user_id=$2 AND connection_id=$3 AND state IN ('joined','connecting')",
        [callId, uid, connectionId],
      );
      const remaining = (
        await c.query(
          "SELECT 1 FROM call_participants WHERE call_id=$1 AND state IN ('joined','connecting','invited') LIMIT 1",
          [callId],
        )
      ).rowCount;
      if (!remaining)
        await c.query(
          "UPDATE calls SET status='ended',ended_at=now(),revision=revision+1 WHERE id=$1 AND status IN ('active','ringing')",
          [callId],
        );
      return people(c, callId);
    });
    await onChange(targets);
  }
  async function routes(app: FastifyInstance) {
    const actors = new WeakMap<FastifyRequest, string>();
    const sessions = new WeakMap<FastifyRequest, string>();
    app.setErrorHandler((e, req, reply) => {
      if (e instanceof Failure)
        return reply.code(e.status).send({ error: e.message });
      if (e instanceof ZodError)
        return reply.code(400).send({ error: "Check the call details." });
      if (e && typeof e === "object" && "code" in e && e.code === "23505")
        return reply.code(409).send({
          error:
            "You already have an active call. Leave it before joining another.",
        });
      req.log.error(e);
      return reply.code(503).send({
        error: "Calling is temporarily unavailable. Please try again.",
      });
    });
    app.addContentTypeParser(
      "application/webhook+json",
      { parseAs: "string" },
      (_req, body, done) => done(null, body),
    );
    app.addHook("preHandler", async (req, reply) => {
      if (req.url.split("?")[0] === "/api/calls/webhook") return;
      if (
        req.method !== "GET" &&
        req.headers.origin !==
          (process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173")
      )
        return reply.code(403).send({ error: "Origin not allowed." });
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });
      if (!session)
        return reply.code(401).send({ error: "Sign in to use calls." });
      actors.set(req, session.user.id);
      sessions.set(req, session.session.id);
    });
    app.get("/api/calls", async (req) => ({
      configured: configured(),
      userId: actors.get(req),
      items: await tx(
        async (c) =>
          (
            await c.query(
              `SELECT vc.id,vc.title,vc.created_by AS "createdBy",vc.conversation_id AS "conversationId",vc.status,vc.starts_at AS "startsAt",vc.duration_minutes AS "durationMinutes",vc.ended_at AS "endedAt",vc.created_at AS "createdAt",vc.revision,(SELECT json_agg(json_build_object('id',u.id,'name',u.name,'email',u.email,'image',u.image,'state',cp.state) ORDER BY cp.user_id) FROM call_participants cp JOIN "user" u ON u.id=cp.user_id WHERE cp.call_id=vc.id) participants FROM calls vc WHERE ${allowed} ORDER BY COALESCE(vc.starts_at,vc.created_at) DESC,vc.id DESC LIMIT 200`,
              [actors.get(req)],
            )
          ).rows,
      ),
    }));
    app.post("/api/calls", async (req) => {
      const input = z
        .object({
          clientId: uuid,
          title: z.string().trim().min(1).max(200),
          conversationId: uuid.nullable().default(null),
          userIds: z.array(z.string().min(1).max(200)).max(30).default([]),
          startsAt: z.iso.datetime({ offset: true }).nullable().default(null),
          durationMinutes: z.number().int().min(5).max(240).default(30),
        })
        .strict()
        .parse(req.body);
      if (
        input.startsAt &&
        new Date(input.startsAt).getTime() < Date.now() + 60000
      )
        throw new Failure(400, "Schedule calls at least one minute ahead.");
      if (!input.startsAt && !configured())
        throw new Failure(
          503,
          "Voice transport is not configured. Scheduled calls can still be created.",
        );
      const uid = actors.get(req)!;
      const result = await tx(async (c) => {
        await c.query('SELECT id FROM "user" WHERE id=$1 FOR UPDATE', [uid]);
        const existing = (
          await c.query("SELECT * FROM calls WHERE id=$1", [input.clientId])
        ).rows[0];
        if (existing) {
          if (existing.created_by !== uid)
            throw new Failure(409, "Call identifier already exists.");
          if (
            existing.title !== input.title ||
            existing.conversation_id !== input.conversationId ||
            existing.duration_minutes !== input.durationMinutes ||
            (existing.starts_at
              ? new Date(existing.starts_at).toISOString()
              : null) !==
              (input.startsAt ? new Date(input.startsAt).toISOString() : null)
          )
            throw new Failure(
              409,
              "That request already created a different call. Start a new call instead.",
            );
          return { id: existing.id, recipients: await people(c, existing.id) };
        }
        const ids = new Set([uid, ...input.userIds]);
        if (input.conversationId) {
          const chat = (
            await c.query("SELECT * FROM conversations WHERE id=$1", [
              input.conversationId,
            ])
          ).rows[0];
          if (!chat) throw new Failure(404, "Conversation not found.");
          const members =
            chat.kind === "team"
              ? await c.query(
                  "SELECT user_id FROM team_members WHERE team_id=$1",
                  [chat.team_id],
                )
              : await c.query(
                  "SELECT user_id FROM conversation_members WHERE conversation_id=$1",
                  [chat.id],
                );
          if (!members.rows.some((r) => r.user_id === uid))
            throw new Failure(404, "Conversation not found.");
          members.rows.forEach((r) => ids.add(r.user_id));
        }
        if (ids.size < 2 || ids.size > 30)
          throw new Failure(400, "Choose between 1 and 29 other participants.");
        if (
          (await c.query('SELECT id FROM "user" WHERE id=ANY($1)', [[...ids]]))
            .rowCount !== ids.size
        )
          throw new Failure(400, "A selected user no longer exists.");
        if (!(await canCallTogether([...ids], c)))
          throw new Failure(403, "Keep beta calls within the prepared Team.");
        const guest = await c.query(
          "SELECT user_id FROM guest_access WHERE user_id=$1 FOR UPDATE",
          [uid],
        );
        if (guest.rowCount && input.durationMinutes > 30)
          throw new Failure(
            403,
            "Beta calls can be scheduled for up to 30 minutes.",
          );
        if (
          guest.rowCount &&
          !(
            await c.query(
              "UPDATE guest_access SET used_calls=used_calls+1 WHERE user_id=$1 AND used_calls<3 RETURNING user_id",
              [uid],
            )
          ).rowCount
        )
          throw new Failure(
            403,
            "Your three beta call attempts have been used. Contact your host.",
          );
        const call = (
          await c.query(
            "INSERT INTO calls(id,title,created_by,conversation_id,status,starts_at,duration_minutes) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
            [
              input.clientId,
              input.title,
              uid,
              input.conversationId,
              input.startsAt ? "scheduled" : "ringing",
              input.startsAt,
              input.durationMinutes,
            ],
          )
        ).rows[0];
        for (const userId of ids)
          await c.query(
            "INSERT INTO call_participants(call_id,user_id,source) VALUES($1,$2,$3)",
            [
              call.id,
              userId,
              input.userIds.includes(userId) || !input.conversationId
                ? "invited"
                : "conversation",
            ],
          );
        await notify(
          c,
          call,
          input.startsAt ? "call.scheduled" : "call.invited",
          [...ids],
        );
        return { id: call.id, recipients: [...ids] };
      });
      await onChange(result.recipients);
      return { id: result.id };
    });
    app.post<{ Params: { id: string } }>("/api/calls/:id/join", async (req) => {
      if (!configured())
        throw new Failure(503, "Voice transport is not configured.");
      const id = uuid.parse(req.params.id),
        uid = actors.get(req)!;
      const { connectionId } = z
        .object({ connectionId: uuid })
        .strict()
        .parse(req.body);
      const result = await tx(async (c) => {
        await c.query('SELECT id FROM "user" WHERE id=$1 FOR UPDATE', [uid]);
        const call = await get(c, id, uid);
        if (["ended", "cancelled"].includes(call.status))
          throw new Failure(409, "This call has ended.");
        if (
          call.starts_at &&
          new Date(call.starts_at).getTime() > Date.now() + 600000
        )
          throw new Failure(
            409,
            "You can join ten minutes before the scheduled start.",
          );
        const old = (
          await c.query(
            "SELECT * FROM call_participants WHERE user_id=$1 AND state IN ('connecting','joined')",
            [uid],
          )
        ).rows[0];
        if (old && (old.call_id !== id || old.connection_id !== connectionId))
          throw new Failure(
            409,
            "You already have a call open in another tab or window. Leave it first.",
          );
        await service().createRoom({
          name: roomName(id),
          emptyTimeout: 120,
          departureTimeout: 30,
          maxParticipants: 30,
        });
        await c.query(
          "UPDATE call_participants SET state='connecting',connection_id=$3,session_id=$4,lease_at=now(),left_at=NULL WHERE call_id=$1 AND user_id=$2",
          [id, uid, connectionId, sessions.get(req)],
        );
        await c.query(
          "UPDATE notification_recipients SET read_at=COALESCE(read_at,now()) WHERE user_id=$1 AND event_id IN(SELECT id FROM notification_events WHERE resource_type='call' AND resource_id=$2)",
          [uid, id],
        );
        const name = (
          await c.query('SELECT name FROM "user" WHERE id=$1', [uid])
        ).rows[0].name;
        const token = new AccessToken(
          process.env.LIVEKIT_API_KEY,
          process.env.LIVEKIT_API_SECRET,
          { identity: `${uid}:${connectionId}`, name, ttl: 30 },
        );
        token.addGrant({
          roomJoin: true,
          room: roomName(id),
          canPublish: true,
          canSubscribe: true,
          canPublishData: false,
          canPublishSources: [
            TrackSource.MICROPHONE,
            TrackSource.SCREEN_SHARE,
            TrackSource.SCREEN_SHARE_AUDIO,
          ],
        });
        return {
          token: await token.toJwt(),
          url: process.env.LIVEKIT_URL,
          callId: id,
          connectionId,
        };
      });
      await onChange(await tx((c) => people(c, id)));
      return result;
    });
    app.post<{ Params: { id: string } }>(
      "/api/calls/:id/leave",
      async (req) => {
        const id = uuid.parse(req.params.id),
          uid = actors.get(req)!;
        const { connectionId } = z
          .object({ connectionId: uuid })
          .parse(req.body);
        await tx((c) => get(c, id, uid));
        await departed(id, uid, connectionId);
        if (configured())
          await service()
            .removeParticipant(roomName(id), `${uid}:${connectionId}`)
            .catch(() => {});
        return { ok: true };
      },
    );
    app.post<{ Params: { id: string } }>("/api/calls/:id/read", async (req) => {
      const id = uuid.parse(req.params.id),
        uid = actors.get(req)!;
      await tx(async (c) => {
        await get(c, id, uid);
        await c.query(
          "UPDATE notification_recipients SET read_at=COALESCE(read_at,now()) WHERE user_id=$1 AND event_id IN(SELECT id FROM notification_events WHERE resource_type='call' AND resource_id=$2)",
          [uid, id],
        );
      });
      await onChange([uid]);
      return { ok: true };
    });
    app.post<{ Params: { id: string } }>(
      "/api/calls/:id/decline",
      async (req) => {
        const id = uuid.parse(req.params.id),
          uid = actors.get(req)!;
        const targets = await tx(async (c) => {
          await get(c, id, uid);
          await c.query(
            "UPDATE call_participants SET state='declined' WHERE call_id=$1 AND user_id=$2 AND state='invited'",
            [id, uid],
          );
          await c.query(
            "UPDATE notification_recipients SET read_at=COALESCE(read_at,now()) WHERE user_id=$1 AND event_id IN (SELECT id FROM notification_events WHERE resource_type='call' AND resource_id=$2)",
            [uid, id],
          );
          return people(c, id);
        });
        await onChange(targets);
        return { ok: true };
      },
    );
    app.post<{ Params: { id: string } }>(
      "/api/calls/:id/invite",
      async (req) => {
        const id = uuid.parse(req.params.id),
          uid = actors.get(req)!;
        const { userIds } = z
          .object({
            userIds: z.array(z.string().min(1).max(200)).min(1).max(29),
          })
          .strict()
          .parse(req.body);
        const targets = await tx(async (c) => {
          const call = await get(c, id, uid);
          if (["ended", "cancelled"].includes(call.status))
            throw new Failure(409, "Call has ended.");
          if (
            (await c.query('SELECT id FROM "user" WHERE id=ANY($1)', [userIds]))
              .rowCount !== new Set(userIds).size
          )
            throw new Failure(400, "A selected user no longer exists.");
          const newlyInvited: string[] = [];
          for (const userId of new Set(userIds)) {
            if (!(await canContact(uid, userId, c)))
              throw new Failure(
                403,
                "Choose participants from your beta Team.",
              );
            const inserted = await c.query(
              "INSERT INTO call_participants(call_id,user_id,source) VALUES($1,$2,'invited') ON CONFLICT DO NOTHING RETURNING user_id",
              [id, userId],
            );
            if (inserted.rowCount) newlyInvited.push(userId);
          }
          const all = await people(c, id);
          if (!(await canCallTogether(all, c)))
            throw new Failure(403, "Keep beta calls within the prepared Team.");
          if (all.length > 30)
            throw new Failure(400, "Calls support up to 30 invitees.");
          if (newlyInvited.length)
            await notify(
              c,
              call,
              call.status === "scheduled" ? "call.scheduled" : "call.invited",
              newlyInvited,
              `call.invited:${randomUUID()}`,
              uid,
            );
          return all;
        });
        await onChange(targets);
        return { ok: true };
      },
    );
    app.post<{ Params: { id: string } }>("/api/calls/:id/end", async (req) => {
      const id = uuid.parse(req.params.id),
        uid = actors.get(req)!;
      const targets = await tx(async (c) => {
        const call = await get(c, id, uid);
        if (call.created_by !== uid)
          throw new Failure(
            403,
            "Only the organizer can end or cancel this call for everyone.",
          );
        if (["ended", "cancelled"].includes(call.status)) return people(c, id);
        const cancelled = call.status === "scheduled";
        await c.query(
          "UPDATE calls SET status=$2,ended_at=now(),revision=revision+1 WHERE id=$1",
          [id, cancelled ? "cancelled" : "ended"],
        );
        const missed = await c.query(
          "UPDATE call_participants SET state=$3 WHERE call_id=$1 AND user_id<>$2 AND state='invited' RETURNING user_id",
          [id, uid, cancelled ? "left" : "missed"],
        );
        await c.query(
          "UPDATE call_participants SET state='left',left_at=now(),lease_at=NULL WHERE call_id=$1 AND state IN ('connecting','joined')",
          [id],
        );
        await notify(
          c,
          call,
          cancelled ? "call.cancelled" : "call.missed",
          cancelled ? await people(c, id) : missed.rows.map((r) => r.user_id),
        );
        return people(c, id);
      });
      if (configured())
        await service()
          .deleteRoom(roomName(id))
          .catch(() => {});
      await onChange(targets);
      return { ok: true };
    });
    app.post("/api/calls/webhook", async (req, reply) => {
      if (!configured()) return reply.code(503).send();
      let event;
      try {
        event = await new WebhookReceiver(
          process.env.LIVEKIT_API_KEY!,
          process.env.LIVEKIT_API_SECRET!,
        ).receive(req.body as string, req.headers.authorization);
      } catch {
        return reply.code(401).send({ error: "Invalid media event." });
      }
      const id = event.room?.name?.replace(/^orbital-/, "");
      if (!id || !uuid.safeParse(id).success) return { ok: true };
      const [uid, connectionId] = event.participant?.identity?.split(":") ?? [];
      if (
        event.event === "participant_joined" &&
        uid &&
        uuid.safeParse(connectionId).success
      ) {
        try {
          await joined(id, uid, connectionId);
        } catch {
          await service()
            .removeParticipant(roomName(id), event.participant!.identity)
            .catch(() => {});
        }
      }
      if (
        event.event === "participant_left" &&
        uid &&
        uuid.safeParse(connectionId).success
      )
        await departed(id, uid, connectionId);
      return { ok: true };
    });
    const timer = setInterval(
      () => void tick().catch((e) => app.log.error(e)),
      15000,
    );
    timer.unref();
    app.addHook("onClose", async () => clearInterval(timer));
  }
  async function revokeSession(sessionId: string, uid: string) {
    const rows = (
      await pool.query(
        "SELECT call_id,user_id,connection_id FROM call_participants WHERE user_id=$2 AND (session_id=$1 OR session_id IS NULL) AND state IN ('joined','connecting')",
        [sessionId, uid],
      )
    ).rows;
    for (const p of rows) {
      await departed(p.call_id, p.user_id, p.connection_id);
      if (configured())
        await service()
          .removeParticipant(
            roomName(p.call_id),
            `${p.user_id}:${p.connection_id}`,
          )
          .catch(() => {});
    }
  }
  return { routes, tick, revokeSession };
}

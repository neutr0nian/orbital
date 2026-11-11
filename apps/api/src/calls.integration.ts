import type { CallsList } from "@teamspace/shared";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import {
  AccessToken,
  RoomServiceClient,
  TokenVerifier,
} from "livekit-server-sdk";
import { strict as assert } from "node:assert";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith("_test"))
  throw Error("Dedicated test database required");
process.env.DATABASE_URL = testUrl;
const { db, pool } = await import("@teamspace/db");
const { createApp } = await import("./app.js");
const { createCallsService } = await import("./calls.js");
test(
  "Voice calls: scheduling, privacy, invitations, reminders, missed calls, tokens and lifecycle",
  { skip: !process.env.LIVEKIT_URL },
  async () => {
    await migrate(db, {
      migrationsFolder: fileURLToPath(
        new URL("../../../packages/db/migrations", import.meta.url),
      ),
    });
    const app = await createApp({ allowTestSignup: true });
    const origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
    const people: { id: string; cookie: string }[] = [];
    const ids: string[] = [];
    try {
      for (const name of ["Call Alice", "Call Bob", "Call Carol"]) {
        const r = await app.inject({
          method: "POST",
          url: "/api/auth/sign-up/email",
          headers: { origin },
          remoteAddress: `127.0.0.${100 + people.length}`,
          payload: {
            name,
            email: `call-${randomUUID()}@example.test`,
            password: `Test-${randomUUID()}`,
          },
        });
        assert.equal(r.statusCode, 200, r.body);
        const cookies = r.headers["set-cookie"];
        people.push({
          id: r.json().user.id,
          cookie: (Array.isArray(cookies) ? cookies : [cookies])
            .filter(Boolean)
            .map((v) => String(v).split(";")[0])
            .join("; "),
        });
      }
      const [alice, bob, carol] = people;
      const call = (
        who: typeof alice | undefined,
        method: "GET" | "POST",
        path = "",
        payload?: unknown,
      ) =>
        app.inject({
          method,
          url: `/api/calls${path}`,
          headers: { origin, ...(who ? { cookie: who.cookie } : {}) },
          ...(payload ? { payload } : {}),
        });
      const create = async (startsAt: string | null = null) => {
        const clientId = randomUUID();
        const payload = {
          clientId,
          title: "Voice test",
          userIds: [bob.id],
          startsAt,
        };
        const r = await call(alice, "POST", "", payload);
        assert.equal(r.statusCode, 200, r.body);
        ids.push(r.json().id);
        assert.equal(
          (await call(alice, "POST", "", payload)).json().id,
          r.json().id,
        );
        return r.json().id as string;
      };
      assert.equal((await call(undefined, "GET")).statusCode, 401);
      const scheduled = await create(
        new Date(Date.now() + 3600000).toISOString(),
      );
      assert.equal(
        (await call(carol, "GET")).json<CallsList>().items.length,
        0,
      );
      assert.equal(
        (
          await call(carol, "POST", `/${scheduled}/join`, {
            connectionId: randomUUID(),
          })
        ).statusCode,
        404,
      );
      assert.equal(
        (
          await call(bob, "POST", `/${scheduled}/join`, {
            connectionId: randomUUID(),
          })
        ).statusCode,
        409,
      );
      assert.equal(
        (await call(bob, "POST", `/${scheduled}/end`, {})).statusCode,
        403,
      );
      assert.equal(
        (
          await call(bob, "POST", `/${scheduled}/invite`, {
            userIds: [carol.id],
          })
        ).statusCode,
        200,
      );
      assert.equal(
        (await call(carol, "GET")).json<CallsList>().items.length,
        1,
      );
      const inbox = await app.inject({
        method: "GET",
        url: "/api/notifications?unread=1",
        headers: { origin, cookie: bob.cookie },
      });
      assert.ok(
        inbox
          .json()
          .items.some((n: { callId: string }) => n.callId === scheduled),
      );
      await pool.query(
        "UPDATE calls SET starts_at=now()+interval '5 minutes' WHERE id=$1",
        [scheduled],
      );
      const svc = createCallsService(async () => {});
      await svc.tick();
      await svc.tick();
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int n FROM notification_events WHERE resource_id=$1 AND kind='call.reminder'",
            [scheduled],
          )
        ).rows[0].n,
        1,
      );
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int n FROM notification_recipients nr JOIN notification_events e ON e.id=nr.event_id WHERE e.resource_id=$1 AND e.kind='call.reminder'",
            [scheduled],
          )
        ).rows[0].n,
        3,
      );
      await call(alice, "POST", `/${scheduled}/end`, {});
      assert.equal(
        (await call(bob, "GET"))
          .json<CallsList>()
          .items.find((c) => c.id === scheduled)?.status,
        "cancelled",
      );
      assert.notEqual(
        (await call(bob, "GET"))
          .json<CallsList>()
          .items.find((c) => c.id === scheduled)
          ?.participants.find((p) => p.id === bob.id)?.state,
        "missed",
      );
      const live = await create();
      const connectionId = randomUUID();
      const join = await call(alice, "POST", `/${live}/join`, { connectionId });
      assert.equal(join.statusCode, 200, join.body);
      const claims = await new TokenVerifier(
        process.env.LIVEKIT_API_KEY!,
        process.env.LIVEKIT_API_SECRET!,
      ).verify(join.json().token);
      assert.equal(claims.video?.room, `orbital-${live}`);
      assert.deepEqual(claims.video?.canPublishSources, [
        "microphone",
        "screen_share",
        "screen_share_audio",
      ]);
      assert.equal(claims.video?.canPublishData, false);
      const live2 = await create();
      assert.equal(
        (
          await call(alice, "POST", `/${live2}/join`, {
            connectionId: randomUUID(),
          })
        ).statusCode,
        409,
      );
      const body = JSON.stringify({
        event: "participant_joined",
        id: randomUUID(),
        room: { name: `orbital-${live}` },
        participant: { identity: `${alice.id}:${connectionId}` },
      });
      const token = new AccessToken(
        process.env.LIVEKIT_API_KEY,
        process.env.LIVEKIT_API_SECRET,
      );
      token.sha256 = createHash("sha256").update(body).digest("base64");
      assert.equal(
        (
          await app.inject({
            method: "POST",
            url: "/api/calls/webhook",
            headers: {
              "content-type": "application/webhook+json",
              authorization: await token.toJwt(),
            },
            payload: body,
          })
        ).statusCode,
        200,
      );
      assert.equal(
        (await call(alice, "GET"))
          .json<CallsList>()
          .items.find((c) => c.id === live)
          ?.participants.find((p) => p.id === alice.id)?.state,
        "joined",
      );
      assert.equal(
        (
          await app.inject({
            method: "POST",
            url: "/api/calls/webhook",
            headers: { "content-type": "application/webhook+json" },
            payload: body,
          })
        ).statusCode,
        401,
      );
      await call(alice, "POST", `/${live}/leave`, {
        connectionId: randomUUID(),
      });
      assert.equal(
        (await call(alice, "GET"))
          .json<CallsList>()
          .items.find((c) => c.id === live)
          ?.participants.find((p) => p.id === alice.id)?.state,
        "joined",
      );
      await call(alice, "POST", `/${live}/leave`, { connectionId });
      await pool.query(
        "UPDATE calls SET created_at=now()-interval '2 minutes' WHERE id=$1",
        [live],
      );
      await svc.tick();
      assert.equal(
        (await call(bob, "GET"))
          .json<CallsList>()
          .items.find((c) => c.id === live)
          ?.participants.find((p) => p.id === bob.id)?.state,
        "invited",
        "A late invitation keeps its full answer window",
      );
      await pool.query(
        "UPDATE call_participants SET invited_at=now()-interval '2 minutes' WHERE call_id=$1",
        [live],
      );
      await svc.tick();
      assert.equal(
        (await call(bob, "GET"))
          .json<CallsList>()
          .items.find((c) => c.id === live)
          ?.participants.find((p) => p.id === bob.id)?.state,
        "missed",
      );
      await call(bob, "POST", `/${live}/read`, {});
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int n FROM notification_recipients nr JOIN notification_events e ON e.id=nr.event_id WHERE user_id=$1 AND e.resource_id=$2 AND read_at IS NULL",
            [bob.id, live],
          )
        ).rows[0].n,
        0,
      );
      const rejoin = await call(alice, "POST", `/${live2}/join`, {
        connectionId: randomUUID(),
      });
      assert.equal(rejoin.statusCode, 200, rejoin.body);
      const logout = await app.inject({
        method: "POST",
        url: "/api/auth/sign-out",
        headers: { origin, cookie: alice.cookie },
        payload: {},
      });
      assert.equal(logout.statusCode, 200, logout.body);
      assert.equal(
        (await call(bob, "GET"))
          .json<CallsList>()
          .items.find((c) => c.id === live2)
          ?.participants.find((p) => p.id === alice.id)?.state,
        "left",
      );
      assert.equal(
        (
          await app.inject({
            method: "POST",
            url: "/api/calls",
            headers: { origin: "https://wrong.example", cookie: alice.cookie },
            payload: {},
          })
        ).statusCode,
        403,
      );
    } finally {
      if (process.env.LIVEKIT_URL) {
        const media = new RoomServiceClient(
          (process.env.LIVEKIT_INTERNAL_URL ?? process.env.LIVEKIT_URL).replace(
            /^ws/,
            "http",
          ),
          process.env.LIVEKIT_API_KEY,
          process.env.LIVEKIT_API_SECRET,
        );
        for (const id of ids)
          await media.deleteRoom(`orbital-${id}`).catch(() => {});
      }
      await pool.query(
        "DELETE FROM notification_events WHERE resource_type='call' AND resource_id=ANY($1::text[])",
        [ids],
      );
      await pool.query("DELETE FROM calls WHERE id=ANY($1::uuid[])", [ids]);
      await pool.query('DELETE FROM "user" WHERE id=ANY($1)', [
        people.map((p) => p.id),
      ]);
      await app.close();
      await pool.end();
    }
  },
);

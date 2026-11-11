import { migrate } from "drizzle-orm/node-postgres/migrator";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
  throw Error("Dedicated test database required");
process.env.DATABASE_URL = url;
const { db, pool } = await import("@teamspace/db");
const { createApp } = await import("./app.js");
test("Personal widgets persist CRUD, validate dates, isolate owners and reject stale writes", async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(
      new URL("../../../packages/db/migrations", import.meta.url),
    ),
  });
  const app = await createApp({ allowTestSignup: true });
  const users: { id: string; cookie: string }[] = [];
  const origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
  try {
    for (let i = 0; i < 2; i++) {
      const r = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers: { origin },
        remoteAddress: `127.0.0.${80 + i}`,
        payload: {
          name: "Widget Test",
          email: `widget-${randomUUID()}@example.test`,
          password: `Test-${randomUUID()}`,
        },
      });
      assert.equal(r.statusCode, 200, r.body);
      const cookies = r.headers["set-cookie"];
      users.push({
        id: r.json().user.id,
        cookie: (Array.isArray(cookies) ? cookies : [cookies])
          .filter(Boolean)
          .map((v) => String(v).split(";")[0])
          .join("; "),
      });
    }
    const call = (
      who: number,
      method: "GET" | "POST" | "PATCH" | "DELETE",
      path = "",
      payload?: unknown,
    ) =>
      app.inject({
        method,
        url: `/api/widgets${path}`,
        headers: {
          origin,
          ...(users[who] ? { cookie: users[who].cookie } : {}),
        },
        ...(payload ? { payload } : {}),
      });
    assert.equal((await call(9, "GET")).statusCode, 401);
    for (const kind of ["todo", "note", "event"]) {
      const created = await call(0, "POST", "", {
        kind,
        title: `Test ${kind}`,
        body: "Private details",
        ...(kind === "event" ? { date: "2026-11-08" } : {}),
      });
      assert.equal(created.statusCode, 200, created.body);
      const item = created.json();
      assert.equal((await call(1, "GET")).json().items.length, 0);
      assert.equal(
        (
          await call(1, "PATCH", `/${item.id}`, {
            revision: 1,
            title: "Wrong owner",
          })
        ).statusCode,
        409,
      );
      const update = await call(0, "PATCH", `/${item.id}`, {
        revision: 1,
        title: "Updated",
        ...(kind === "todo" ? { completed: true } : {}),
      });
      assert.equal(update.statusCode, 200, update.body);
      assert.equal(update.json().revision, 2);
      assert.equal(
        (await call(0, "PATCH", `/${item.id}`, { revision: 1, title: "Stale" }))
          .statusCode,
        409,
      );
      if (kind === "event")
        assert.equal(
          (await call(0, "PATCH", `/${item.id}`, { revision: 2, date: null }))
            .statusCode,
          409,
        );
      assert.equal(
        (await call(1, "DELETE", `/${item.id}?revision=2`)).statusCode,
        409,
      );
      assert.equal(
        (await call(0, "DELETE", `/${item.id}?revision=2`)).statusCode,
        200,
      );
    }
    assert.equal(
      (await call(0, "POST", "", { kind: "event", title: "Missing date" }))
        .statusCode,
      400,
    );
    assert.equal(
      (
        await call(0, "POST", "", {
          kind: "event",
          title: "Bad date",
          date: "2026-02-30",
        })
      ).statusCode,
      400,
    );
    assert.equal((await call(0, "GET")).json().items.length, 0);
  } finally {
    await pool.query('DELETE FROM "user" WHERE id=ANY($1)', [
      users.map((u) => u.id),
    ]);
    await app.close();
    await pool.end();
  }
});

import type { Ticket } from "@teamspace/shared";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith("_test"))
  throw new Error("Dedicated test database required");
process.env.DATABASE_URL = testUrl;
const { db, pool } = await import("@teamspace/db");
const { createApp } = await import("./app.js");
test("Sprints ticket CRUD, board persistence, admin policies, cross-Team links, conflicts, and pagination", async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(
      new URL("../../../packages/db/migrations", import.meta.url),
    ),
  });
  const app = await createApp({ allowTestSignup: true });
  const origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
  const people: { id: string; email: string; cookie: string }[] = [];
  try {
    for (const name of ["Sprint Admin", "Sprint Member", "Other Team"]) {
      const email = `sprint-${randomUUID()}@example.test`;
      const r = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers: { origin },
        remoteAddress: `127.0.0.${people.length + 30}`,
        payload: { name, email, password: `Test-${randomUUID()}` },
      });
      assert.equal(r.statusCode, 200, r.body);
      const cookies = r.headers["set-cookie"];
      people.push({
        id: r.json().user.id,
        email,
        cookie: (Array.isArray(cookies) ? cookies : [cookies])
          .filter(Boolean)
          .map((v) => String(v).split(";")[0])
          .join("; "),
      });
    }
    const [admin, member, outsider] = people;
    const call = (
      who: typeof admin | undefined,
      method: "GET" | "POST" | "PATCH" | "DELETE",
      url: string,
      payload?: unknown,
    ) =>
      app.inject({
        method,
        url,
        headers: { origin, ...(who ? { cookie: who.cookie } : {}) },
        ...(payload ? { payload } : {}),
      });
    const createTeam = async (who: typeof admin) => {
      const r = await call(who, "POST", "/api/chat/teams", {
        name: "Sprint test",
      });
      assert.equal(r.statusCode, 200, r.body);
      return r.json().teamId as string;
    };
    const team = await createTeam(admin),
      other = await createTeam(outsider);
    const base = `/api/sprints/teams/${team}`;
    await call(admin, "POST", `/api/chat/teams/${team}/members`, {
      email: member.email,
    });
    assert.equal(
      (await call(undefined, "GET", "/api/sprints/teams")).statusCode,
      401,
    );
    assert.equal((await call(outsider, "GET", base)).statusCode, 404);
    assert.equal((await call(member, "GET", base)).statusCode, 200);
    const sprint = await call(admin, "POST", `${base}/sprints`, {
      name: "Sprint 1",
      startDate: "2026-11-09",
      durationDays: 14,
      status: "active",
    });
    assert.equal(sprint.statusCode, 200, sprint.body);
    const s = sprint.json();
    assert.equal(
      (
        await call(member, "POST", `${base}/sprints`, {
          name: "Forbidden",
          startDate: "2026-11-09",
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await call(admin, "POST", `${base}/sprints`, {
          name: "Invalid",
          startDate: "2026-02-30",
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await call(admin, "POST", `${base}/sprints`, {
          name: "Too long",
          startDate: "2026-11-09",
          durationDays: 91,
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await call(admin, "POST", `${base}/sprints`, {
          name: "Active 2",
          startDate: "2026-11-09",
          status: "active",
        })
      ).statusCode,
      409,
    );
    const version = await call(admin, "POST", `${base}/versions`, {
      name: "1.0",
      releaseDate: "2026-11-20",
    });
    assert.equal(version.statusCode, 200, version.body);
    const v = version.json();
    assert.equal(
      (await call(admin, "POST", `${base}/versions`, { name: "1.0" }))
        .statusCode,
      409,
    );
    assert.equal(
      (
        await call(member, "PATCH", `${base}/versions/${v.id}`, {
          revision: 1,
          name: "No",
        })
      ).statusCode,
      403,
    );
    const otherSprint = (
      await call(outsider, "POST", `/api/sprints/teams/${other}/sprints`, {
        name: "Other",
        startDate: "2026-11-09",
      })
    ).json();
    assert.equal(
      (
        await call(member, "POST", `${base}/tickets`, {
          title: "Cross-Team",
          sprintId: otherSprint.id,
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await call(member, "POST", `${base}/tickets`, {
          title: "Invalid assignee",
          assigneeId: outsider.id,
        })
      ).statusCode,
      400,
    );
    const created = await call(member, "POST", `${base}/tickets`, {
      title: "Build ticket workflow",
      type: "story",
      points: 5,
      assigneeId: member.id,
      sprintId: s.id,
      fixVersionId: v.id,
    });
    assert.equal(created.statusCode, 200, created.body);
    const ticket = created.json();
    assert.ok(ticket.number > 0);
    assert.equal(
      (await call(undefined, "GET", "/api/sprints/search?q=workflow"))
        .statusCode,
      401,
    );
    const searchResult = await call(
      member,
      "GET",
      "/api/sprints/search?q=workflow",
    );
    assert.equal(searchResult.statusCode, 200);
    assert.ok(searchResult.json().some((t: Ticket) => t.id === ticket.id));
    assert.deepEqual(
      (await call(outsider, "GET", "/api/sprints/search?q=workflow")).json(),
      [],
    );
    assert.deepEqual(
      (await call(member, "GET", "/api/sprints/search?q=%25%25")).json(),
      [],
    );
    assert.equal(
      (await call(member, "GET", `/api/sprints/search?q=${"a".repeat(201)}`))
        .statusCode,
      400,
    );

    assert.equal(
      (
        await call(outsider, "PATCH", `${base}/tickets/${ticket.id}`, {
          revision: 1,
          title: "No",
        })
      ).statusCode,
      404,
    );
    const moved = await call(member, "PATCH", `${base}/tickets/${ticket.id}`, {
      revision: 1,
      status: "in_progress",
    });
    assert.equal(moved.statusCode, 200, moved.body);
    assert.equal(moved.json().revision, 2);
    assert.equal(
      (
        await call(admin, "PATCH", `${base}/tickets/${ticket.id}`, {
          revision: 1,
          title: "Stale",
        })
      ).statusCode,
      409,
    );
    assert.equal(
      (await call(admin, "DELETE", `${base}/tickets/${ticket.id}?revision=1`))
        .statusCode,
      409,
    );
    const csrf = await app.inject({
      method: "PATCH",
      url: `${base}/tickets/${ticket.id}`,
      headers: { cookie: admin.cookie, origin: "https://evil.test" },
      payload: { revision: 2, title: "No" },
    });
    assert.equal(csrf.statusCode, 403);
    const list = await call(
      member,
      "GET",
      `${base}/tickets?sprint=${s.id}&status=in_progress&q=workflow`,
    );
    assert.equal(list.statusCode, 200, list.body);
    assert.equal(list.json().items[0].id, ticket.id);
    const changed = await call(admin, "PATCH", `${base}/sprints/${s.id}`, {
      revision: 1,
      durationDays: 7,
      status: "completed",
    });
    assert.equal(changed.statusCode, 200, changed.body);
    assert.equal(changed.json().durationDays, 7);
    const released = await call(admin, "PATCH", `${base}/versions/${v.id}`, {
      revision: 1,
      status: "released",
    });
    assert.equal(released.statusCode, 200, released.body);
    assert.equal(
      (await call(member, "DELETE", `${base}/sprints/${s.id}?revision=2`))
        .statusCode,
      403,
    );
    assert.equal(
      (await call(admin, "DELETE", `${base}/sprints/${s.id}?revision=2`))
        .statusCode,
      200,
    );
    assert.equal(
      (await call(admin, "DELETE", `${base}/versions/${v.id}?revision=2`))
        .statusCode,
      200,
    );
    const after = (await call(member, "GET", `${base}/tickets`)).json()
      .items[0];
    assert.equal(after.sprintId, null);
    assert.equal(after.fixVersionId, null);
    assert.equal(after.status, "in_progress");
    assert.equal(after.revision, 4);
    await pool.query(
      "INSERT INTO sprint_tickets (team_id,title) SELECT $1,'Page ticket '||n FROM generate_series(1,105) n",
      [team],
    );
    const page1 = (await call(admin, "GET", `${base}/tickets`)).json();
    assert.equal(page1.items.length, 100);
    assert.equal(page1.total, 106);
    const page2 = (
      await call(admin, "GET", `${base}/tickets?before=${page1.nextCursor}`)
    ).json();
    assert.equal(page2.items.length, 6);
    assert.equal(
      new Set([...page1.items, ...page2.items].map((t) => t.id)).size,
      106,
    );
    assert.equal(
      (await call(member, "DELETE", `${base}/tickets/${ticket.id}?revision=4`))
        .statusCode,
      200,
    );
    const bulkTickets = [];
    for (const title of ["Bulk A", "Bulk B"])
      bulkTickets.push(
        (await call(member, "POST", `${base}/tickets`, { title })).json(),
      );
    const targets = bulkTickets.map((t) => ({ id: t.id, revision: 1 }));
    assert.equal(
      (
        await call(outsider, "POST", `${base}/tickets/bulk`, {
          tickets: targets,
          operation: "delete",
        })
      ).statusCode,
      404,
    );
    assert.equal(
      (
        await call(member, "POST", `${base}/tickets/bulk`, {
          tickets: [targets[0], { ...targets[1], revision: 99 }],
          operation: "update",
          changes: { status: "review" },
        })
      ).statusCode,
      409,
    );
    const unchanged = (await call(member, "GET", `${base}/tickets`)).json()
      .items;
    assert.equal(
      unchanged.find((t: Ticket) => t.id === targets[0].id).revision,
      1,
    );
    const bulkResult = await call(member, "POST", `${base}/tickets/bulk`, {
      tickets: targets,
      operation: "update",
      changes: {
        status: "review",
        priority: "high",
        assigneeId: admin.id,
        sprintId: null,
        fixVersionId: null,
      },
    });
    assert.equal(bulkResult.statusCode, 200, bulkResult.body);
    assert.equal(bulkResult.json().affected, 2);
    const updatedBulk = (await call(member, "GET", `${base}/tickets`))
      .json()
      .items.filter((t: Ticket) =>
        targets.some((target) => target.id === t.id),
      );
    assert.equal(updatedBulk.length, 2);
    for (const t of updatedBulk) {
      assert.equal(t.status, "review");
      assert.equal(t.priority, "high");
      assert.equal(t.assigneeId, admin.id);
      assert.equal(t.revision, 2);
    }
    assert.equal(
      (
        await call(member, "POST", `${base}/tickets/bulk`, {
          tickets: targets.map((t) => ({ ...t, revision: 2 })),
          operation: "delete",
        })
      ).statusCode,
      200,
    );
    const former = await call(member, "POST", `${base}/tickets`, {
      title: "Historical assignment",
      assigneeId: member.id,
    });
    assert.equal(former.statusCode, 200, former.body);
    await call(admin, "DELETE", `/api/chat/teams/${team}/members/${member.id}`);
    const historicalMove = await call(
      admin,
      "PATCH",
      `${base}/tickets/${former.json().id}`,
      { revision: 1, status: "review" },
    );
    assert.equal(historicalMove.statusCode, 200, historicalMove.body);

    assert.equal(
      (await call(member, "GET", `${base}/tickets`)).statusCode,
      404,
    );
  } finally {
    if (people.length) {
      await pool.query("DELETE FROM teams WHERE created_by=ANY($1::text[])", [
        people.map((p) => p.id),
      ]);
      await pool.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [
        people.map((p) => p.id),
      ]);
    }
    await app.close();
    await pool.end();
  }
});

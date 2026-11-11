import type { HomeSnapshot } from "@teamspace/shared";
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
test("Home aggregates only accessible work, personal events and invited calls", async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(
      new URL("../../../packages/db/migrations", import.meta.url),
    ),
  });
  const app = await createApp({ allowTestSignup: true });
  const origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
  const users: { id: string; cookie: string }[] = [];
  const teams: string[] = [];
  const calls: string[] = [];
  const day = new Date().toISOString().slice(0, 10);
  const shift = (days: number) =>
    new Date(new Date(`${day}T12:00:00Z`).getTime() + days * 86400000)
      .toISOString()
      .slice(0, 10);
  try {
    for (let i = 0; i < 2; i++) {
      const r = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers: { origin },
        remoteAddress: `127.0.0.${140 + i}`,
        payload: {
          name: "Home Test",
          email: `home-${randomUUID()}@example.test`,
          password: `Test-${randomUUID()}`,
        },
      });
      assert.equal(r.statusCode, 200, r.body);
      const cookie = r.headers["set-cookie"];
      users.push({
        id: r.json().user.id,
        cookie: (Array.isArray(cookie) ? cookie : [cookie])
          .filter(Boolean)
          .map((v) => String(v).split(";")[0])
          .join("; "),
      });
    }
    for (const u of users) {
      const team = (
        await pool.query(
          "INSERT INTO teams(name,created_by) VALUES($1,$2) RETURNING id",
          ["Home fixture", u.id],
        )
      ).rows[0].id;
      teams.push(team);
      await pool.query(
        "INSERT INTO team_members(team_id,user_id,role) VALUES($1,$2,'admin')",
        [team, u.id],
      );
    }
    const sprint = (
      await pool.query(
        "INSERT INTO sprints(team_id,name,start_date,duration_days,status) VALUES($1,'Overdue sprint',$2,7,'active') RETURNING id",
        [teams[0], shift(-14)],
      )
    ).rows[0].id;
    for (const [status, priority] of [
      ["in_progress", "urgent"],
      ["review", "high"],
      ["done", "medium"],
    ])
      await pool.query(
        "INSERT INTO sprint_tickets(team_id,title,status,priority,assignee_id,sprint_id,points) VALUES($1,'Visible ticket',$2,$3,$4,$5,3)",
        [teams[0], status, priority, users[0].id, sprint],
      );
    await pool.query(
      "INSERT INTO sprint_tickets(team_id,title,status,priority,assignee_id) VALUES($1,'Must stay private','review','urgent',$2)",
      [teams[1], users[0].id],
    );
    for (const u of users)
      await pool.query(
        "INSERT INTO personal_widget_items(user_id,kind,title,date) VALUES($1,'event',$2,$3)",
        [u.id, u.id === users[0].id ? "My event" : "Private event", day],
      );
    await pool.query(
      "INSERT INTO fix_versions(team_id,name,release_date) VALUES($1,'Upcoming release',$2)",
      [teams[0], shift(3)],
    );
    for (let i = 0; i < 2; i++) {
      const call = (
        await pool.query(
          "INSERT INTO calls(title,created_by,status,starts_at) VALUES($1,$2,'scheduled',now()+interval '1 hour') RETURNING id",
          [i ? "Private call" : "Invited call", users[1].id],
        )
      ).rows[0].id;
      calls.push(call);
      await pool.query(
        "INSERT INTO call_participants(call_id,user_id) VALUES($1,$2)",
        [call, users[i].id],
      );
    }
    const get = (cookie?: string, query = `day=${day}&timezone=UTC`) =>
      app.inject({
        method: "GET",
        url: `/api/home?${query}`,
        headers: { origin, ...(cookie ? { cookie } : {}) },
      });
    assert.equal((await get()).statusCode, 401);
    assert.equal((await get(users[0].cookie, "day=bad")).statusCode, 400);
    assert.equal(
      (await get(users[0].cookie, `day=${day}&timezone=Invalid/Zone`))
        .statusCode,
      400,
    );
    const result = await get(users[0].cookie);
    assert.equal(result.statusCode, 200, result.body);
    const snapshot = result.json<HomeSnapshot>();
    assert.deepEqual(snapshot.stats, {
      myOpen: 2,
      teamInProgress: 1,
      teamReview: 1,
      activeSprints: 1,
    });
    assert.equal(snapshot.myTickets.length, 2);
    assert.equal(snapshot.myTickets[0].priority, "urgent");
    assert.equal(snapshot.sprints[0].total, 3);
    assert.equal(snapshot.sprints[0].done, 1);
    assert.equal(snapshot.sprints[0].points, 9);
    assert.equal(snapshot.sprints[0].donePoints, 3);
    assert.equal(snapshot.sprints[0].endDate, shift(-8));
    assert.equal(snapshot.deadlines.length, 2);
    assert.ok(snapshot.agenda.some((a) => a.title === "Invited call"));
    assert.ok(snapshot.agenda.some((a) => a.title === "My event"));
    assert.ok(!JSON.stringify(snapshot).includes("Private"));
    assert.ok(!JSON.stringify(snapshot).includes("Must stay private"));
    await pool.query(
      "DELETE FROM team_members WHERE team_id=$1 AND user_id=$2",
      [teams[0], users[0].id],
    );
    const revoked = (await get(users[0].cookie)).json<HomeSnapshot>();
    assert.equal(revoked.myTickets.length, 0);
    assert.equal(revoked.sprints.length, 0);
    assert.equal(revoked.deadlines.length, 0);
    assert.equal(revoked.stats.myOpen, 0);
  } finally {
    await pool.query("DELETE FROM calls WHERE id=ANY($1::uuid[])", [calls]);
    await pool.query("DELETE FROM teams WHERE id=ANY($1::uuid[])", [teams]);
    await pool.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [
      users.map((u) => u.id),
    ]);
    await app.close();
    await pool.end();
  }
});

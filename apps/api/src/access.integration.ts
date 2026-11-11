import { migrate } from "drizzle-orm/node-postgres/migrator";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith("_test"))
  throw new Error("A dedicated test database is required.");
process.env.DATABASE_URL = testUrl;
const { db, pool } = await import("@teamspace/db");
const { createApp } = await import("./app.js");
const { consumeGuestQuota } = await import("./access.js");
const { platformTools } = await import("./agent/platform-tools.js");
const origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
function cookies(r: { headers: Record<string, unknown> }) {
  const values = r.headers["set-cookie"];
  return (Array.isArray(values) ? values : [values])
    .filter(Boolean)
    .map((v) => String(v).split(";")[0])
    .join("; ");
}
test("waitlist acceptance, OBO admin authorization, temporary password gate, quotas and expiry", async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(
      new URL("../../../packages/db/migrations", import.meta.url),
    ),
  });
  const app = await createApp({ allowTestSignup: true });
  const unique = randomUUID();
  const email = `admin-${unique}@example.test`;
  const guestEmail = `guest-${unique}@example.test`;
  const password = `Test-${unique}`;
  let adminId: string | undefined, guestId: string | undefined;
  let chatId: string | undefined;
  const oldAdmins = process.env.ORBITAL_ADMIN_EMAILS;
  process.env.ORBITAL_ADMIN_EMAILS = email;
  const send = (
    method: "POST" | "GET" | "PATCH",
    url: string,
    payload?: unknown,
    cookie?: string,
  ) =>
    app.inject({
      method,
      url,
      headers: { origin, ...(cookie ? { cookie } : {}) },
      ...(payload ? { payload: payload as object } : {}),
    });
  try {
    const signup = await send("POST", "/api/auth/sign-up/email", {
      name: "Access Admin",
      email,
      password,
    });
    assert.equal(signup.statusCode, 200, signup.body);
    adminId = signup.json().user.id;
    const adminCookie = cookies(signup);
    const joined = await send("POST", "/api/waitlist", {
      firstName: "Guest",
      lastName: "Tester",
      email: guestEmail,
    });
    assert.equal(joined.statusCode, 200, joined.body);
    await send("POST", "/api/waitlist", {
      firstName: "Guest",
      lastName: "Tester",
      email: guestEmail,
    });
    assert.equal(
      (
        await pool.query("SELECT id FROM waitlist_entries WHERE email=$1", [
          guestEmail,
        ])
      ).rowCount,
      1,
    );
    assert.equal((await send("GET", "/api/admin/users")).statusCode, 401);
    const list = await send(
      "GET",
      "/api/admin/waitlist",
      undefined,
      adminCookie,
    );
    assert.equal(list.statusCode, 200, list.body);
    const entry = list.json().entries.find((e: any) => e.email === guestEmail);
    assert.ok(entry);
    const approved = await send(
      "POST",
      `/api/admin/waitlist/${entry.id}/approve`,
      { hours: 24, orbChats: 2, orbMessages: 3, pages: 1 },
      adminCookie,
    );
    assert.equal(approved.statusCode, 200, approved.body);
    guestId = approved.json().userId;
    const temporaryPassword = approved.json().temporaryPassword;
    assert.ok(temporaryPassword.length >= 24);
    assert.equal(
      (
        await send(
          "POST",
          `/api/admin/waitlist/${entry.id}/approve`,
          { hours: 24, orbChats: 2, orbMessages: 3, pages: 1 },
          adminCookie,
        )
      ).statusCode,
      409,
    );
    const login = await send("POST", "/api/auth/sign-in/email", {
      email: guestEmail,
      password: temporaryPassword,
    });
    assert.equal(login.statusCode, 200, login.body);
    const guestCookie = cookies(login);
    assert.equal(
      (await send("GET", "/api/admin/users", undefined, guestCookie))
        .statusCode,
      403,
    );
    assert.equal(
      (await send("GET", "/api/pages", undefined, guestCookie)).statusCode,
      403,
    );
    const state = await send("GET", "/api/access", undefined, guestCookie);
    assert.equal(state.json().requiresPasswordChange, true);
    assert.equal(
      (
        await send(
          "POST",
          "/api/access/password",
          { currentPassword: "incorrect", newPassword: password },
          guestCookie,
        )
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await send(
          "POST",
          "/api/access/password",
          { currentPassword: temporaryPassword, newPassword: password },
          guestCookie,
        )
      ).statusCode,
      200,
    );
    assert.equal(
      (
        await send(
          "POST",
          "/api/chat/teams",
          { name: "Forbidden Team" },
          guestCookie,
        )
      ).statusCode,
      403,
    );
    assert.equal(
      (await send("POST", "/api/pages", { title: "Allowed Page" }, guestCookie))
        .statusCode,
      200,
    );
    assert.equal(
      (await send("POST", "/api/pages", { title: "Over quota" }, guestCookie))
        .statusCode,
      403,
    );
    const deniedControl = await send(
      "PATCH",
      "/api/admin/orb",
      { enabled: false, dailyRequests: 0 },
      guestCookie,
    );
    assert.equal(deniedControl.statusCode, 403);
    const oldControl = (
      await send("GET", "/api/admin/orb", undefined, adminCookie)
    ).json();
    try {
      assert.equal(
        (
          await send(
            "PATCH",
            "/api/admin/orb",
            { enabled: false, dailyRequests: 100 },
            adminCookie,
          )
        ).statusCode,
        200,
      );
      assert.equal(
        (await send("POST", "/api/agent/runs", {}, guestCookie)).statusCode,
        503,
      );
    } finally {
      await send(
        "PATCH",
        "/api/admin/orb",
        { enabled: true, dailyRequests: oldControl.dailyRequests },
        adminCookie,
      );
    }
    const demo = (
      await pool.query(
        "SELECT demo_team_id FROM guest_access WHERE user_id=$1",
        [guestId],
      )
    ).rows[0].demo_team_id;
    assert.ok(demo);
    const preparedAgain = await send(
      "POST",
      `/api/admin/users/${guestId}/prepare-demo`,
      {},
      adminCookie,
    );
    assert.equal(preparedAgain.json().teamId, demo);
    const protectedDelete = await app.inject({
      method: "DELETE",
      url: `/api/chat/teams/${demo}`,
      headers: { origin, cookie: guestCookie },
    });
    assert.equal(protectedDelete.statusCode, 403);
    const sampleTicket = (
      await pool.query(
        "SELECT id,revision FROM sprint_tickets WHERE team_id=$1 LIMIT 1",
        [demo],
      )
    ).rows[0];
    const bulkDelete = await send(
      "POST",
      `/api/sprints/teams/${demo}/tickets/bulk`,
      { operation: "delete", tickets: [sampleTicket] },
      guestCookie,
    );
    assert.equal(bulkDelete.statusCode, 403);
    assert.equal(
      (
        await pool.query("SELECT 1 FROM sprint_tickets WHERE id=$1", [
          sampleTicket.id,
        ])
      ).rowCount,
      1,
    );
    assert.equal(
      (
        await pool.query("SELECT 1 FROM sprint_tickets WHERE team_id=$1", [
          demo,
        ])
      ).rowCount,
      3,
    );
    assert.equal(
      (await send("GET", "/api/access", undefined, guestCookie)).json().features
        .calls,
      true,
    );
    const outsider = await send("POST", "/api/auth/sign-up/email", {
      name: "Private outsider",
      email: `outsider-${unique}@example.test`,
      password,
    });
    const outsiderId = outsider.json().user.id;
    try {
      const search = await send(
        "GET",
        `/api/chat/users?q=outsider-${unique}`,
        undefined,
        guestCookie,
      );
      assert.deepEqual(search.json(), []);
      const blocked = await send(
        "POST",
        "/api/chat/direct",
        { email: `outsider-${unique}@example.test` },
        guestCookie,
      );
      assert.equal(blocked.statusCode, 404);
      const { canContact } = await import("./beta.js");
      assert.equal(await canContact(guestId!, outsiderId), false);
      assert.equal(await canContact(outsiderId, guestId!), false);
      assert.equal(await canContact(guestId!, adminId!), true);
      const { canCallTogether } = await import("./beta.js");
      assert.equal(
        await canCallTogether([guestId!, adminId!, outsiderId], pool),
        false,
      );
      assert.equal(await canCallTogether([guestId!, adminId!], pool), true);
      for (let i = 0; i < 3; i++) {
        const call = await send(
          "POST",
          "/api/calls",
          {
            clientId: randomUUID(),
            title: "Beta review",
            userIds: [adminId],
            startsAt: new Date(Date.now() + 3600000).toISOString(),
          },
          guestCookie,
        );
        assert.equal(call.statusCode, 200, call.body);
      }
      const over = await send(
        "POST",
        "/api/calls",
        {
          clientId: randomUUID(),
          title: "Over quota",
          userIds: [adminId],
          startsAt: new Date(Date.now() + 3600000).toISOString(),
        },
        guestCookie,
      );
      assert.equal(over.statusCode, 403, over.body);
    } finally {
      await pool.query('DELETE FROM "user" WHERE id=$1', [outsiderId]);
    }
    const createPage = platformTools(app, async () => {
      throw new Error("Snapshot is not needed for page creation");
    }).find((tool) => tool.name === "create_page")!;
    await assert.rejects(
      createPage.invoke(
        { title: "Tool bypass attempt" },
        { uid: guestId!, cookie: guestCookie, context: {} },
      ),
      /allowance has been reached/,
    );
    const csrf = await app.inject({
      method: "PATCH",
      url: `/api/admin/users/${guestId}/access`,
      headers: { cookie: adminCookie },
      payload: { disabled: true },
    });
    assert.equal(csrf.statusCode, 403);
    const concurrent = await Promise.allSettled(
      Array.from({ length: 8 }, () =>
        consumeGuestQuota(guestId!, "orbMessages"),
      ),
    );
    assert.equal(concurrent.filter((v) => v.status === "fulfilled").length, 3);
    assert.equal(
      (
        await send(
          "POST",
          "/api/feedback",
          { message: "A useful guest feedback example", category: "idea" },
          guestCookie,
        )
      ).statusCode,
      200,
    );
    assert.equal(
      (
        await send(
          "PATCH",
          `/api/admin/users/${guestId}/access`,
          { disabled: true },
          adminCookie,
        )
      ).statusCode,
      200,
    );
    assert.equal(
      (await send("GET", "/api/pages", undefined, guestCookie)).statusCode,
      403,
    );
    await pool.query(
      "UPDATE guest_access SET disabled=false WHERE user_id=$1",
      [guestId],
    );
    const direct = await send(
      "POST",
      "/api/chat/direct",
      { email: guestEmail },
      adminCookie,
    );
    assert.equal(direct.statusCode, 200, direct.body);
    chatId = direct.json().id;
    const socket = await app.injectWS("/api/notifications/events", {
      headers: { origin, cookie: guestCookie },
    });
    const closed = new Promise<number>((resolve, reject) => {
      const timeout = setTimeout(
        () =>
          reject(new Error("Expired guest notification socket stayed open")),
        2000,
      );
      socket.once("close", (code) => {
        clearTimeout(timeout);
        resolve(code);
      });
    });
    await pool.query(
      "UPDATE guest_access SET disabled=false,expires_at=now()-interval '1 minute' WHERE user_id=$1",
      [guestId],
    );
    const message = await send(
      "POST",
      `/api/chat/conversations/${chatId}/messages`,
      { body: "Access revoked after stream opened", clientId: randomUUID() },
      adminCookie,
    );
    assert.equal(message.statusCode, 200, message.body);
    assert.equal(await closed, 1008);
    assert.equal(
      (await send("GET", "/api/pages", undefined, guestCookie)).statusCode,
      403,
    );
    for (let attempt = 0; attempt < 4; attempt++) {
      const response = await app.inject({
        method: "POST",
        url: "/api/access/password",
        remoteAddress: `127.0.1.${attempt + 1}`,
        headers: { origin, cookie: guestCookie },
        payload: {
          currentPassword: "incorrect",
          newPassword: "Valid-new-password-123",
        },
      });
      assert.equal(response.statusCode, attempt < 3 ? 400 : 429, response.body);
    }
    assert.equal(
      (await send("GET", "/api/access", undefined, guestCookie)).statusCode,
      200,
    );
    await pool.query(
      "UPDATE guest_access SET expires_at=now()+interval '1 day' WHERE user_id=$1",
      [guestId],
    );
    const reset = await send(
      "POST",
      `/api/admin/users/${guestId}/reset-password`,
      {},
      adminCookie,
    );
    assert.equal(reset.statusCode, 200, reset.body);
    assert.equal(
      (await send("GET", "/api/settings", undefined, guestCookie)).statusCode,
      401,
    );
    const replacement = await send("POST", "/api/auth/sign-in/email", {
      email: guestEmail,
      password: reset.json().temporaryPassword,
    });
    assert.equal(replacement.statusCode, 200, replacement.body);
    assert.equal(
      (await send("GET", "/api/pages", undefined, cookies(replacement)))
        .statusCode,
      403,
    );
    const secrets = await pool.query(
      "SELECT details::text FROM access_audit WHERE target_id=$1",
      [guestId],
    );
    assert.ok(
      secrets.rows.every((r) => !r.details.includes(temporaryPassword)),
    );
  } finally {
    process.env.ORBITAL_ADMIN_EMAILS = oldAdmins;
    await app.close();
    await pool.query("DELETE FROM waitlist_entries WHERE email=$1", [
      guestEmail,
    ]);
    if (chatId)
      await pool.query("DELETE FROM conversations WHERE id=$1", [chatId]);
    await pool.query("DELETE FROM pages WHERE owner_id=$1", [guestId]);
    await pool.query("DELETE FROM calls WHERE created_by=$1", [guestId]);
    await pool.query("DELETE FROM teams WHERE created_by=$1", [adminId]);
    await pool.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [
      [adminId, guestId].filter(Boolean),
    ]);
  }
});
test("production signup is closed even with a valid registration form", async () => {
  const app = await createApp();
  try {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers: { origin },
      payload: {
        name: "No access",
        email: `blocked-${randomUUID()}@example.test`,
        password: "A-valid-password-123",
      },
    });
    assert.equal(response.statusCode, 403);
  } finally {
    await app.close();
  }
});

import { migrate } from "drizzle-orm/node-postgres/migrator";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith("_test"))
  throw new Error(
    "Set TEST_DATABASE_URL to a dedicated database ending in _test.",
  );
process.env.DATABASE_URL = testUrl;
const { db, pool } = await import("@teamspace/db");
const { createApp } = await import("./app.js");
test("database-backed signup, login, session persistence, and revocation", async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(
      new URL("../../../packages/db/migrations", import.meta.url),
    ),
  });
  const app = await createApp({ allowTestSignup: true });
  const email = `auth-${randomUUID()}@example.test`;
  const password = `Test-${randomUUID()}`;
  const headers = { origin: process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173" };
  function cookie(response: { headers: Record<string, unknown> }) {
    const value = response.headers["set-cookie"];
    return (Array.isArray(value) ? value : [value])
      .filter(Boolean)
      .map((item) => String(item).split(";")[0])
      .join("; ");
  }
  async function post(
    path: string,
    payload: Record<string, string>,
    sessionCookie?: string,
  ) {
    return app.inject({
      method: "POST",
      url: `/api/auth/${path}`,
      headers: {
        ...headers,
        ...(sessionCookie ? { cookie: sessionCookie } : {}),
      },
      payload,
    });
  }
  try {
    const weak = await post("sign-up/email", {
      name: "Test User",
      email,
      password: "short",
    });
    assert.equal(weak.statusCode, 400);
    const signup = await post("sign-up/email", {
      name: "Test User",
      email,
      password,
    });
    assert.equal(signup.statusCode, 200, signup.body);
    const signupCookie = cookie(signup);
    assert.ok(signupCookie.includes("session_token="));
    const rows = await pool.query(
      'SELECT password FROM account WHERE user_id = (SELECT id FROM "user" WHERE email = $1)',
      [email],
    );
    assert.equal(rows.rowCount, 1);
    assert.notEqual(rows.rows[0].password, password);
    assert.ok(rows.rows[0].password.length > 64);
    const duplicate = await post("sign-up/email", {
      name: "Duplicate",
      email,
      password,
    });
    assert.equal(duplicate.statusCode, 422);
    const me = await app.inject({
      method: "GET",
      url: "/api/me",
      headers: { cookie: signupCookie },
    });
    assert.equal(me.statusCode, 200);
    assert.equal(me.json().user.email, email);
    const signout = await post("sign-out", {}, signupCookie);
    assert.equal(signout.statusCode, 200);
    const revoked = await app.inject({
      method: "GET",
      url: "/api/me",
      headers: { cookie: signupCookie },
    });
    assert.equal(revoked.statusCode, 401);
    const invalid = await post("sign-in/email", {
      email,
      password: "incorrect-password",
    });
    assert.equal(invalid.statusCode, 401);
    const login = await post("sign-in/email", { email, password });
    assert.equal(login.statusCode, 200, login.body);
    const restored = await app.inject({
      method: "GET",
      url: "/api/me",
      headers: { cookie: cookie(login) },
    });
    assert.equal(restored.statusCode, 200);
    assert.equal(restored.json().user.name, "Test User");
    await post("sign-out", {}, cookie(login));
  } finally {
    await pool.query('DELETE FROM "user" WHERE email = $1', [email]);
    await app.close();
    await pool.end();
  }
});

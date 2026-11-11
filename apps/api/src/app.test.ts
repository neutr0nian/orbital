import { pool } from "@teamspace/db";
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createApp } from "./app.js";
test("health, session boundary, and realtime authentication", async () => {
  const app = await createApp();
  try {
    const health = await app.inject({ method: "GET", url: "/api/health" });
    assert.equal(health.statusCode, 200);
    assert.equal(health.json().status, "ok");
    const me = await app.inject({ method: "GET", url: "/api/me" });
    assert.equal(me.statusCode, 401);
    const cors = await app.inject({
      method: "OPTIONS",
      url: "/api/me",
      headers: {
        origin: "https://untrusted.example",
        "access-control-request-method": "GET",
      },
    });
    assert.notEqual(
      cors.headers["access-control-allow-origin"],
      "https://untrusted.example",
    );
    await app.ready();
    const socket = await app.injectWS("/api/realtime");
    const code = await new Promise<number>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Socket did not reject unauthenticated client")),
        3000,
      );
      socket.on("close", (code) => {
        clearTimeout(timeout);
        resolve(code);
      });
    });
    assert.equal(code, 1008);
  } finally {
    await app.close();
    await pool.end();
  }
});

import {
  HocuspocusProvider,
  HocuspocusProviderWebsocket,
} from "@hocuspocus/provider";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";
import * as Y from "yjs";
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith("_test"))
  throw new Error("A dedicated test database is required.");
process.env.DATABASE_URL = testUrl;
const { db, pool } = await import("@teamspace/db");
const { createApp } = await import("./app.js");
async function until(check: () => boolean | Promise<boolean>, message: string) {
  const end = Date.now() + 8000;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error(message);
}
test("Pages CRUD, effective user/Team permissions, collaboration, persistence, and revocation", async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(
      new URL("../../../packages/db/migrations", import.meta.url),
    ),
  });
  const app = await createApp({ allowTestSignup: true });
  const address = await app.listen({ port: 0, host: "127.0.0.1" });
  const origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
  const people: { id: string; email: string; cookie: string }[] = [];
  const sessions: {
    provider: HocuspocusProvider;
    transport: HocuspocusProviderWebsocket;
    document: Y.Doc;
    closed: boolean;
    denied: boolean;
  }[] = [];
  async function call(
    person: (typeof people)[number] | undefined,
    method: "GET" | "POST" | "PATCH" | "DELETE",
    url: string,
    payload?: unknown,
  ) {
    return app.inject({
      method,
      url,
      remoteAddress: `127.0.0.${person ? people.indexOf(person) + 20 : people.length + 10}`,
      headers: { origin, ...(person ? { cookie: person.cookie } : {}) },
      ...(payload ? { payload } : {}),
    });
  }
  async function connect(
    person: (typeof people)[number],
    id: string,
    expectAllowed = true,
  ) {
    class CookieSocket extends WebSocket {
      constructor(url: string) {
        super(url, { headers: { origin, cookie: person.cookie } });
        // A provider can be destroyed while its retry socket is still connecting.
        // Synchronization/authentication assertions below cover connection failures.
        this.on("error", () => {});
      }
    }
    const document = new Y.Doc();
    const transport = new HocuspocusProviderWebsocket({
      url: address.replace("http:", "ws:") + "/api/pages/collaboration",
      WebSocketPolyfill: CookieSocket,
      delay: 100,
      minDelay: 20,
      maxDelay: 200,
      initialDelay: 0,
    });
    const entry = {
      document,
      transport,
      provider: null as unknown as HocuspocusProvider,
      closed: false,
      denied: false,
    };
    entry.provider = new HocuspocusProvider({
      name: id,
      document,
      websocketProvider: transport,
      token: "cookie-session",
      onClose: () => {
        entry.closed = true;
      },
      onAuthenticationFailed: () => {
        entry.denied = true;
      },
    });
    entry.provider.attach();
    sessions.push(entry);
    await until(
      () => (expectAllowed ? entry.provider.isSynced : entry.denied),
      expectAllowed
        ? "Collaboration did not sync"
        : "Unauthorized connection was not rejected",
    );
    return entry;
  }
  function addParagraph(session: (typeof sessions)[number], text: string) {
    const paragraph = new Y.XmlElement("paragraph");
    const xmlText = new Y.XmlText();
    xmlText.insert(0, text);
    paragraph.insert(0, [xmlText]);
    session.document.getXmlFragment("default").push([paragraph]);
  }
  try {
    for (const name of ["Owner", "Editor", "Viewer", "Outsider"]) {
      const email = `pages-${randomUUID()}@example.test`;
      const result = await call(undefined, "POST", "/api/auth/sign-up/email", {
        name,
        email,
        password: randomUUID(),
      });
      assert.equal(result.statusCode, 200, result.body);
      const cookie = (
        Array.isArray(result.headers["set-cookie"])
          ? result.headers["set-cookie"]
          : [result.headers["set-cookie"]]
      )
        .filter(Boolean)
        .map((v) => String(v).split(";")[0])
        .join("; ");
      people.push({ id: result.json().user.id, email, cookie });
    }
    const [owner, editor, viewer, outsider] = people;
    assert.equal((await call(undefined, "GET", "/api/pages")).statusCode, 401);
    const created = await call(owner, "POST", "/api/pages", {
      title: "Feature spec",
    });
    assert.equal(created.statusCode, 200, created.body);
    const id = created.json().id;
    assert.equal(
      (await call(editor, "GET", `/api/pages/${id}`)).statusCode,
      404,
    );
    assert.deepEqual((await call(editor, "GET", "/api/pages")).json(), []);
    const forbidden = await connect(outsider, id, false);
    forbidden.provider.destroy();
    forbidden.transport.destroy();
    const renamed = await call(owner, "PATCH", `/api/pages/${id}`, {
      title: "Feature specification",
      version: 1,
    });
    assert.equal(renamed.statusCode, 200);
    assert.equal(
      (
        await call(owner, "PATCH", `/api/pages/${id}`, {
          title: "Stale overwrite",
          version: 1,
        })
      ).statusCode,
      409,
    );
    const team = (
      await call(owner, "POST", "/api/chat/teams", { name: "Pages test Team" })
    ).json();
    for (const person of [editor, viewer])
      assert.equal(
        (
          await call(owner, "POST", `/api/chat/teams/${team.teamId}/members`, {
            email: person.email,
          })
        ).statusCode,
        200,
      );
    assert.equal(
      (
        await call(owner, "POST", `/api/pages/${id}/shares`, {
          kind: "team",
          teamId: team.teamId,
          role: "viewer",
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (await call(editor, "GET", `/api/pages/${id}`)).json().role,
      "viewer",
    );
    assert.equal(
      (
        await call(owner, "POST", `/api/pages/${id}/shares`, {
          kind: "user",
          email: editor.email,
          role: "editor",
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (await call(editor, "GET", `/api/pages/${id}`)).json().role,
      "editor",
    );
    assert.equal(
      (
        await call(viewer, "PATCH", `/api/pages/${id}`, {
          title: "Blocked",
          version: 2,
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await call(editor, "POST", `/api/pages/${id}/shares`, {
          kind: "user",
          email: outsider.email,
          role: "editor",
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (await call(editor, "DELETE", `/api/pages/${id}`)).statusCode,
      403,
    );
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aRZ0AAAAASUVORK5CYII=",
      "base64",
    );
    const upload = (
      person: typeof owner | undefined,
      payload: Buffer,
      type = "image/png",
      uploadOrigin = origin,
    ) =>
      app.inject({
        method: "POST",
        url: `/api/pages/${id}/images`,
        headers: {
          origin: uploadOrigin,
          "content-type": type,
          ...(person ? { cookie: person.cookie } : {}),
        },
        payload,
      });
    assert.equal((await upload(undefined, png)).statusCode, 401);
    assert.equal((await upload(viewer, png)).statusCode, 403);
    assert.equal((await upload(outsider, png)).statusCode, 404);
    assert.equal(
      (await upload(editor, png, "image/png", "https://other.test")).statusCode,
      403,
    );
    assert.equal(
      (await upload(editor, Buffer.from("<script>bad</script>"))).statusCode,
      400,
    );
    assert.equal((await upload(editor, png, "image/svg+xml")).statusCode, 415);
    assert.equal(
      (await upload(editor, Buffer.alloc(5 * 1024 * 1024 + 1))).statusCode,
      413,
    );
    const image = await upload(editor, png);
    assert.equal(image.statusCode, 200, image.body);
    const imagePath = image.json().src;
    const imageRead = await call(viewer, "GET", imagePath);
    assert.equal(imageRead.statusCode, 200, imageRead.body);
    assert.equal(imageRead.headers["content-type"], "image/png");
    assert.equal(imageRead.headers["x-content-type-options"], "nosniff");
    assert.deepEqual(imageRead.rawPayload, png);
    assert.equal((await call(outsider, "GET", imagePath)).statusCode, 404);
    assert.equal((await call(undefined, "GET", imagePath)).statusCode, 401);
    const a = await connect(owner, id),
      b = await connect(editor, id),
      v = await connect(viewer, id);
    addParagraph(a, "Owner concurrent edit");
    addParagraph(b, "Editor concurrent edit");
    await until(
      () =>
        a.document
          .getXmlFragment("default")
          .toString()
          .includes("Editor concurrent edit") &&
        b.document
          .getXmlFragment("default")
          .toString()
          .includes("Owner concurrent edit") &&
        v.document
          .getXmlFragment("default")
          .toString()
          .includes("Editor concurrent edit"),
      "Concurrent edits did not converge",
    );
    addParagraph(v, "Unauthorized viewer edit");
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(
      a.document
        .getXmlFragment("default")
        .toString()
        .includes("Unauthorized viewer edit"),
      false,
    );
    await until(async () => {
      const state = (
        await pool.query("SELECT state FROM pages WHERE id=$1", [id])
      ).rows[0].state;
      const doc = new Y.Doc();
      Y.applyUpdate(doc, state);
      const content = doc.getXmlFragment("default").toString();
      doc.destroy();
      return (
        content.includes("Owner concurrent edit") &&
        content.includes("Editor concurrent edit") &&
        !content.includes("Unauthorized viewer edit")
      );
    }, "Collaborative content was not durably persisted");
    // A Team member removal must disconnect the active viewer and revoke HTTP access.
    v.closed = false;
    assert.equal(
      (
        await call(
          owner,
          "DELETE",
          `/api/chat/teams/${team.teamId}/members/${viewer.id}`,
        )
      ).statusCode,
      200,
    );
    await until(() => v.closed, "Removed Team member stayed connected");
    assert.equal(
      (await call(viewer, "GET", `/api/pages/${id}`)).statusCode,
      404,
    );
    v.provider.destroy();
    v.transport.destroy();
    // Removing the Team grant must not override a stronger individual Editor grant.
    assert.equal(
      (
        await call(
          owner,
          "DELETE",
          `/api/pages/${id}/shares/team/${team.teamId}`,
        )
      ).statusCode,
      200,
    );
    assert.equal(
      (await call(editor, "GET", `/api/pages/${id}`)).json().role,
      "editor",
    );
    for (const entry of [a, b]) {
      entry.provider.destroy();
      entry.transport.destroy();
    }
    const reloaded = await connect(owner, id);
    assert.ok(
      reloaded.document
        .getXmlFragment("default")
        .toString()
        .includes("Owner concurrent edit"),
    );
    assert.equal(
      (
        await call(owner, "POST", `/api/pages/${id}/shares`, {
          kind: "user",
          email: outsider.email,
          role: "viewer",
        })
      ).statusCode,
      200,
    );
    const out = await connect(outsider, id);
    out.closed = false;
    assert.equal(
      (await call(outsider, "POST", "/api/auth/sign-out", {})).statusCode,
      200,
    );
    await until(() => out.closed, "Signed-out reader stayed connected");
    out.provider.destroy();
    out.transport.destroy();
    assert.equal((await call(viewer, "GET", imagePath)).statusCode, 404);
    const shares = (await call(owner, "GET", `/api/pages/${id}/shares`)).json();
    assert.equal(shares.users.length, 2);
    assert.equal(
      (await call(owner, "DELETE", `/api/pages/${id}`)).statusCode,
      200,
    );
    assert.equal(
      (await call(owner, "GET", `/api/pages/${id}`)).statusCode,
      404,
    );
    assert.equal(
      (await pool.query("SELECT 1 FROM page_images WHERE page_id=$1", [id]))
        .rowCount,
      0,
    );
    assert.equal(
      (
        await pool.query("SELECT 1 FROM page_user_shares WHERE page_id=$1", [
          id,
        ])
      ).rowCount,
      0,
    );
  } finally {
    for (const entry of sessions) {
      entry.provider.destroy();
      entry.transport.destroy();
      entry.document.destroy();
    }
    await app.close();
    if (people.length) {
      const ids = people.map((p) => p.id);
      await pool.query("DELETE FROM pages WHERE owner_id=ANY($1::text[])", [
        ids,
      ]);
      await pool.query("DELETE FROM teams WHERE created_by=ANY($1::text[])", [
        ids,
      ]);
      await pool.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [ids]);
    }
    await pool.end();
  }
});

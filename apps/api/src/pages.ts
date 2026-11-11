import { Server, type Connection, type Document } from "@hocuspocus/server";
import { pool, runTransaction } from "@teamspace/db";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import * as Y from "yjs";
import { z, ZodError } from "zod";
import { assertGuestAccess } from "./access.js";
import { auth } from "./auth.js";
import { canContact } from "./beta.js";

type Role = "owner" | "editor" | "viewer";
type Identity = {
  id: string;
  sessionId: string;
  name: string;
  image?: string | null;
};
type Page = {
  id: string;
  title: string;
  ownerId: string;
  ownerName: string;
  role: Role;
  version: number;
  updatedAt: Date;
  createdAt: Date;
};
class PageError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const idInput = z.string().uuid();
const roleInput = z.enum(["viewer", "editor"]);
export const pageAccessSelect = `SELECT p.id,p.title,p.owner_id AS "ownerId",u.name AS "ownerName",p.version,p.updated_at AS "updatedAt",p.created_at AS "createdAt",
 CASE WHEN p.owner_id=$1 THEN 'owner'
 WHEN EXISTS(SELECT 1 FROM page_user_shares s WHERE s.page_id=p.id AND s.user_id=$1 AND s.role='editor')
 OR EXISTS(SELECT 1 FROM page_team_shares s JOIN team_members tm ON tm.team_id=s.team_id WHERE s.page_id=p.id AND tm.user_id=$1 AND s.role='editor') THEN 'editor'
 WHEN EXISTS(SELECT 1 FROM page_user_shares s WHERE s.page_id=p.id AND s.user_id=$1)
 OR EXISTS(SELECT 1 FROM page_team_shares s JOIN team_members tm ON tm.team_id=s.team_id WHERE s.page_id=p.id AND tm.user_id=$1) THEN 'viewer' ELSE NULL END AS role
 FROM pages p JOIN "user" u ON u.id=p.owner_id`;
async function access(
  id: string,
  uid: string,
  client: Pool | PoolClient = pool,
) {
  const page = (
    await client.query<Page>(`${pageAccessSelect} WHERE p.id=$2`, [uid, id])
  ).rows[0];
  if (!page?.role) throw new PageError(404, "Page not found.");
  return page;
}
const tx = <T>(work: (client: PoolClient) => Promise<T>) =>
  runTransaction(pool, work);
async function owned(c: PoolClient, id: string, uid: string) {
  await c.query("SELECT id FROM pages WHERE id=$1 FOR UPDATE", [id]);
  const page = await access(id, uid, c);
  if (page.role !== "owner")
    throw new PageError(
      403,
      "Only the page owner can manage sharing or delete this page.",
    );
  return page;
}
export function createPagesService() {
  const actors = new WeakMap<FastifyRequest, Identity>();
  const origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
  function disconnect(connection: Connection<Identity>, reason: string) {
    connection.close({ code: 4403, reason });
    connection.webSocket.close(4403, reason);
  }
  function disconnectPage(id: string) {
    const document = server.hocuspocus.documents.get(id);
    if (document)
      for (const connection of document.getConnections())
        disconnect(connection, "Page permissions changed.");
  }
  function presence(document: Document) {
    const users = new Map<string, Identity>();
    for (const c of document.getConnections()) {
      const identity = c.context as Identity;
      if (identity?.id) users.set(identity.id, identity);
    }
    document.broadcastStateless(
      JSON.stringify({
        type: "presence",
        users: [...users.values()].map(({ id, name, image }) => ({
          id,
          name,
          image,
        })),
      }),
    );
  }
  async function validate(connection: Connection<Identity>) {
    const session = await auth.api.getSession({
      headers: connection.request.headers,
    });
    if (!session || session.session.id !== connection.context.sessionId)
      throw new PageError(401, "Session expired.");
    await assertGuestAccess(session.user.id);
    const page = await access(connection.document.name, session.user.id);
    return page;
  }
  const server = new Server<Identity>({
    quiet: true,
    debounce: 400,
    maxDebounce: 1500,
    async onAuthenticate(data) {
      idInput.parse(data.documentName);
      if (data.request.headers.get("origin") !== origin)
        throw new Error("Origin not allowed.");
      const session = await auth.api.getSession({
        headers: data.request.headers,
      });
      if (!session) throw new Error("Unauthorized");
      await assertGuestAccess(session.user.id);
      const page = await access(data.documentName, session.user.id);
      data.connectionConfig.readOnly = page.role === "viewer";
      return {
        id: session.user.id,
        sessionId: session.session.id,
        name: session.user.name,
        image: session.user.image,
      };
    },
    async onLoadDocument({ documentName }) {
      const result = await pool.query("SELECT state FROM pages WHERE id=$1", [
        documentName,
      ]);
      if (!result.rowCount) throw new Error("Page not found.");
      return new Uint8Array(result.rows[0].state);
    },
    async beforeHandleMessage({ connection, document }) {
      // Check passive readers too before applying and broadcasting any new update.
      for (const peer of document.getConnections()) {
        try {
          const page = await validate(peer);
          peer.readOnly = page.role === "viewer";
        } catch {
          disconnect(peer, "Page access changed.");
        }
      }
      const page = await validate(connection);
      connection.readOnly = page.role === "viewer";
    },
    async onStoreDocument({ document, documentName }) {
      const state = Buffer.from(Y.encodeStateAsUpdate(document));
      const vector = Array.from(Y.encodeStateVector(document));
      try {
        const stored = await pool.query(
          "UPDATE pages SET state=$2,updated_at=now() WHERE id=$1 RETURNING id",
          [documentName, state],
        );
        if (stored.rowCount)
          document.broadcastStateless(
            JSON.stringify({ type: "persisted", vector }),
          );
      } catch (error) {
        document.broadcastStateless(JSON.stringify({ type: "save-error" }));
        throw error;
      }
    },
    async connected({ connection }) {
      presence(connection.document);
      const row = (
        await pool.query("SELECT state FROM pages WHERE id=$1", [
          connection.document.name,
        ])
      ).rows[0];
      if (row) {
        const persisted = new Y.Doc();
        try {
          Y.applyUpdate(persisted, row.state);
          connection.sendStateless(
            JSON.stringify({
              type: "persisted",
              vector: Array.from(Y.encodeStateVector(persisted)),
            }),
          );
        } finally {
          persisted.destroy();
        }
      }
    },
    async onDisconnect({ documentName, instance }) {
      const document = instance.documents.get(documentName);
      if (document) presence(document);
    },
  });
  const collaboration = server.hocuspocus;
  async function refreshAccess() {
    for (const document of collaboration.documents.values()) {
      for (const connection of document.getConnections()) {
        try {
          const page = await validate(connection);
          if (connection.readOnly !== (page.role === "viewer"))
            disconnect(connection, "Page permission changed.");
        } catch {
          disconnect(connection, "Page access removed.");
        }
      }
    }
  }
  function revokeSession(sessionId: string) {
    for (const document of collaboration.documents.values())
      for (const connection of document.getConnections())
        if (connection.context.sessionId === sessionId)
          disconnect(connection, "Signed out.");
  }
  async function routes(app: FastifyInstance) {
    const accessTimer = setInterval(() => {
      void refreshAccess();
    }, 15000);
    accessTimer.unref();
    const imageTypes = ["image/png", "image/jpeg", "image/webp", "image/gif"];
    app.addContentTypeParser(
      imageTypes,
      { parseAs: "buffer", bodyLimit: 5 * 1024 * 1024 },
      (_request, body, done) => done(null, body),
    );
    app.setErrorHandler((error, request, reply) => {
      if (error instanceof ZodError)
        return reply.code(400).send({ error: "Check the supplied fields." });
      if ((error as { code?: string }).code === "FST_ERR_CTP_BODY_TOO_LARGE")
        return reply
          .code(413)
          .send({ error: "Images must be 5 MB or smaller." });
      if (
        (error as { code?: string }).code === "FST_ERR_CTP_INVALID_MEDIA_TYPE"
      )
        return reply
          .code(415)
          .send({ error: "Choose a PNG, JPEG, WebP, or GIF image." });
      if (error instanceof PageError)
        return reply.code(error.status).send({ error: error.message });
      request.log.error(error);
      return reply
        .code(500)
        .send({ error: "Unable to complete the page request." });
    });
    app.addHook("preHandler", async (request, reply) => {
      if (request.method !== "GET" && request.headers.origin !== origin)
        return reply.code(403).send({ error: "Origin not allowed." });
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(request.headers),
      });
      if (!session) return reply.code(401).send({ error: "Unauthorized" });
      actors.set(request, {
        id: session.user.id,
        sessionId: session.session.id,
        name: session.user.name,
        image: session.user.image,
      });
    });
    app.get(
      "/api/pages/collaboration",
      { websocket: true },
      (socket, request) => {
        if (request.headers.origin !== origin) {
          socket.close(1008, "Origin not allowed");
          return;
        }
        const req = new Request(
          new URL(
            request.url,
            process.env.BETTER_AUTH_URL ?? "http://127.0.0.1:3001",
          ),
          { headers: fromNodeHeaders(request.headers) },
        );
        const client = collaboration.handleConnection(socket, req);
        socket.on("message", (data) => {
          const bytes = Array.isArray(data)
            ? Buffer.concat(data)
            : data instanceof ArrayBuffer
              ? new Uint8Array(data)
              : data;
          void client.handleMessage(bytes);
        });
        socket.on("close", (code, reason) =>
          client.handleClose({ code, reason: reason.toString() }),
        );
        socket.on("error", (error) => request.log.warn(error));
      },
    );
    app.get("/api/pages", async (request) => {
      const uid = actors.get(request)!.id;
      return (
        await pool.query(
          `SELECT * FROM (${pageAccessSelect}) available WHERE role IS NOT NULL ORDER BY "updatedAt" DESC,id`,
          [uid],
        )
      ).rows;
    });
    app.post("/api/pages", async (request) => {
      const { title } = z
        .object({
          title: z.string().trim().min(1).max(200).default("Untitled"),
        })
        .parse(request.body ?? {});
      const doc = new Y.Doc();
      doc.getXmlFragment("default").insert(0, [new Y.XmlElement("paragraph")]);
      try {
        return (
          await pool.query(
            "INSERT INTO pages (owner_id,title,state) VALUES ($1,$2,$3) RETURNING id",
            [
              actors.get(request)!.id,
              title,
              Buffer.from(Y.encodeStateAsUpdate(doc)),
            ],
          )
        ).rows[0];
      } finally {
        doc.destroy();
      }
    });
    app.post<{ Params: { id: string } }>(
      "/api/pages/:id/append-text",
      async (request) => {
        const id = idInput.parse(request.params.id),
          uid = actors.get(request)!.id;
        const input = z
          .object({
            text: z.string().trim().min(1).max(10000),
            expectedHash: z.string().length(64),
          })
          .strict()
          .parse(request.body);
        let delta: Uint8Array | undefined;
        await tx(async (c) => {
          await c.query("SELECT id FROM pages WHERE id=$1 FOR UPDATE", [id]);
          const page = await access(id, uid, c);
          if (page.role === "viewer")
            throw new PageError(403, "This page is view only.");
          const live = collaboration.documents.get(id);
          const state: Buffer = live
            ? Buffer.from(Y.encodeStateAsUpdate(live))
            : (await c.query("SELECT state FROM pages WHERE id=$1", [id]))
                .rows[0].state;
          const hash = createHash("sha256")
            .update(page.title)
            .update(state)
            .digest("hex");
          if (hash !== input.expectedHash)
            throw new PageError(
              409,
              "The Page changed. Ask Orbital to refresh its draft before approving.",
            );
          const doc = new Y.Doc();
          try {
            Y.applyUpdate(doc, state);
            const vector = Y.encodeStateVector(doc);
            const fragment = doc.getXmlFragment("default");
            const nodes = input.text.split("\n").map((line) => {
              const el = new Y.XmlElement("paragraph"),
                text = new Y.XmlText();
              if (line) text.insert(0, line);
              el.insert(0, [text]);
              return el;
            });
            fragment.insert(fragment.length, nodes);
            delta = Y.encodeStateAsUpdate(doc, vector);
            await c.query(
              "UPDATE pages SET state=$2,version=version+1,updated_at=now() WHERE id=$1",
              [id, Buffer.from(Y.encodeStateAsUpdate(doc))],
            );
          } finally {
            doc.destroy();
          }
        });
        const live = collaboration.documents.get(id);
        if (live && delta) Y.applyUpdate(live, delta, "assistant-approved");
        return { id, ok: true };
      },
    );
    app.post<{ Params: { id: string } }>(
      "/api/pages/:id/flush",
      async (request) => {
        const id = idInput.parse(request.params.id);
        const page = await access(id, actors.get(request)!.id);
        if (page.role === "viewer")
          throw new PageError(403, "This page is view only.");
        const document = collaboration.documents.get(id);
        if (document)
          await collaboration.storeDocumentHooks(
            document,
            {
              document,
              documentName: id,
              instance: collaboration,
              clientsCount: document.getConnectionsCount(),
              lastContext: actors.get(request)!,
              lastTransactionOrigin: null,
            },
            true,
          );
        return { ok: true };
      },
    );
    app.post<{ Params: { id: string } }>(
      "/api/pages/:id/images",
      { bodyLimit: 5 * 1024 * 1024 },
      async (request, reply) => {
        const pageId = idInput.parse(request.params.id),
          uid = actors.get(request)!.id;
        const type = (request.headers["content-type"] ?? "").split(";")[0];
        const bytes = request.body;
        if (
          !Buffer.isBuffer(bytes) ||
          !bytes.length ||
          !imageTypes.includes(type)
        )
          throw new PageError(
            400,
            "Choose a PNG, JPEG, WebP, or GIF image (up to 5 MB).",
          );
        const valid =
          type === "image/png"
            ? bytes
                .subarray(0, 8)
                .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
            : type === "image/jpeg"
              ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
              : type === "image/gif"
                ? ["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString())
                : bytes.subarray(0, 4).toString() === "RIFF" &&
                  bytes.subarray(8, 12).toString() === "WEBP";
        if (!valid)
          throw new PageError(400, "The file does not match its image type.");
        const image = await tx(async (c) => {
          await c.query("SELECT id FROM pages WHERE id=$1 FOR UPDATE", [
            pageId,
          ]);
          const page = await access(pageId, uid, c);
          if (page.role === "viewer")
            throw new PageError(403, "This page is view only.");
          const total = (
            await c.query(
              "SELECT COALESCE(sum(octet_length(bytes)),0)::int AS bytes FROM page_images WHERE page_id=$1",
              [pageId],
            )
          ).rows[0].bytes;
          if (total + bytes.length > 50 * 1024 * 1024)
            throw new PageError(
              413,
              "This Page has reached its 50 MB image storage limit.",
            );
          return (
            await c.query(
              "INSERT INTO page_images(page_id,uploaded_by,media_type,bytes) VALUES ($1,$2,$3,$4) RETURNING id",
              [pageId, uid, type, bytes],
            )
          ).rows[0];
        });
        reply.header("Cache-Control", "no-store");
        return { id: image.id, src: `/api/pages/${pageId}/images/${image.id}` };
      },
    );
    app.get<{ Params: { id: string; imageId: string } }>(
      "/api/pages/:id/images/:imageId",
      async (request, reply) => {
        const pageId = idInput.parse(request.params.id),
          imageId = idInput.parse(request.params.imageId);
        await access(pageId, actors.get(request)!.id);
        const row = (
          await pool.query(
            "SELECT media_type,bytes FROM page_images WHERE id=$1 AND page_id=$2",
            [imageId, pageId],
          )
        ).rows[0];
        if (!row) throw new PageError(404, "Image not found.");
        return reply
          .header("Cache-Control", "private, no-store")
          .header("X-Content-Type-Options", "nosniff")
          .header("Content-Disposition", "inline")
          .type(row.media_type)
          .send(row.bytes);
      },
    );
    app.get<{ Params: { id: string } }>("/api/pages/:id", async (request) =>
      access(idInput.parse(request.params.id), actors.get(request)!.id),
    );
    app.patch<{ Params: { id: string } }>("/api/pages/:id", async (request) => {
      const id = idInput.parse(request.params.id),
        uid = actors.get(request)!.id;
      const input = z
        .object({
          title: z.string().trim().min(1).max(200),
          version: z.number().int().positive(),
        })
        .parse(request.body);
      return tx(async (c) => {
        await c.query("SELECT id FROM pages WHERE id=$1 FOR UPDATE", [id]);
        const page = await access(id, uid, c);
        if (page.role === "viewer")
          throw new PageError(403, "This page is view only.");
        const changed = await c.query(
          "UPDATE pages SET title=$2,version=version+1,updated_at=now() WHERE id=$1 AND version=$3 RETURNING id",
          [id, input.title, input.version],
        );
        if (!changed.rowCount)
          throw new PageError(
            409,
            "The title changed in another session. Reload before saving.",
          );
        return { ok: true };
      });
    });
    app.delete<{ Params: { id: string } }>(
      "/api/pages/:id",
      async (request) => {
        const id = idInput.parse(request.params.id);
        await tx(async (c) => {
          await owned(c, id, actors.get(request)!.id);
          await c.query("DELETE FROM pages WHERE id=$1", [id]);
        });
        disconnectPage(id);
        return { ok: true };
      },
    );
    app.get<{ Params: { id: string } }>(
      "/api/pages/:id/shares",
      async (request) => {
        const id = idInput.parse(request.params.id);
        return tx(async (c) => {
          await owned(c, id, actors.get(request)!.id);
          const users = (
            await c.query(
              'SELECT u.id,u.name,u.email,u.image,s.role FROM page_user_shares s JOIN "user" u ON u.id=s.user_id WHERE s.page_id=$1 ORDER BY lower(u.name)',
              [id],
            )
          ).rows;
          const teams = (
            await c.query(
              "SELECT t.id,t.name,s.role FROM page_team_shares s JOIN teams t ON t.id=s.team_id WHERE s.page_id=$1 ORDER BY lower(t.name)",
              [id],
            )
          ).rows;
          return { users, teams };
        });
      },
    );
    app.post<{ Params: { id: string } }>(
      "/api/pages/:id/shares",
      async (request) => {
        const id = idInput.parse(request.params.id),
          uid = actors.get(request)!.id;
        const input = z
          .discriminatedUnion("kind", [
            z.object({
              kind: z.literal("user"),
              email: z
                .email()
                .max(254)
                .transform((s) => s.toLowerCase()),
              role: roleInput,
            }),
            z.object({
              kind: z.literal("team"),
              teamId: idInput,
              role: roleInput,
            }),
          ])
          .parse(request.body);
        await tx(async (c) => {
          const page = await owned(c, id, uid);
          if (input.kind === "user") {
            const person = (
              await c.query('SELECT id FROM "user" WHERE lower(email)=$1', [
                input.email,
              ])
            ).rows[0];
            if (!person || !(await canContact(uid, person.id, c)))
              throw new PageError(404, "User not found.");
            if (person.id === page.ownerId)
              throw new PageError(400, "The owner already has full access.");
            await c.query(
              "INSERT INTO page_user_shares (page_id,user_id,role) VALUES ($1,$2,$3) ON CONFLICT (page_id,user_id) DO UPDATE SET role=EXCLUDED.role",
              [id, person.id, input.role],
            );
          } else {
            if (
              !(
                await c.query(
                  "SELECT 1 FROM team_members WHERE team_id=$1 AND user_id=$2",
                  [input.teamId, uid],
                )
              ).rowCount
            )
              throw new PageError(404, "Team not found.");
            await c.query(
              "INSERT INTO page_team_shares (page_id,team_id,role) VALUES ($1,$2,$3) ON CONFLICT (page_id,team_id) DO UPDATE SET role=EXCLUDED.role",
              [id, input.teamId, input.role],
            );
          }
        });
        disconnectPage(id);
        return { ok: true };
      },
    );
    app.delete<{ Params: { id: string; kind: string; target: string } }>(
      "/api/pages/:id/shares/:kind/:target",
      async (request) => {
        const id = idInput.parse(request.params.id),
          kind = z.enum(["user", "team"]).parse(request.params.kind),
          target = z.string().min(1).max(128).parse(request.params.target);
        await tx(async (c) => {
          await owned(c, id, actors.get(request)!.id);
          await c.query(
            kind === "user"
              ? "DELETE FROM page_user_shares WHERE page_id=$1 AND user_id=$2"
              : "DELETE FROM page_team_shares WHERE page_id=$1 AND team_id=$2",
            [id, target],
          );
        });
        disconnectPage(id);
        return { ok: true };
      },
    );
    app.addHook("onClose", async () => {
      clearInterval(accessTimer);
      await server.destroy();
    });
  }
  async function agentSnapshot(pageId: string, uid: string) {
    const page = await access(idInput.parse(pageId), uid);
    const live = collaboration.documents.get(pageId);
    const state: Buffer = live
      ? Buffer.from(Y.encodeStateAsUpdate(live))
      : (await pool.query("SELECT state FROM pages WHERE id=$1", [pageId]))
          .rows[0].state;
    return { title: page.title, state };
  }
  return { routes, refreshAccess, revokeSession, agentSnapshot };
}

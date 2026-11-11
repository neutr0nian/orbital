import { pool } from "@teamspace/db";
import {
  parseChatDocument,
  type ChatDocument,
  type ChatNode,
} from "@teamspace/shared";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance } from "fastify";
import type { PoolClient } from "pg";
import { z, ZodError } from "zod";
import { auth } from "./auth.js";
export class ContentError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
type Query = Pick<PoolClient, "query">;
export function normalizeContent(input: unknown): ChatDocument {
  let doc: ChatDocument;
  try {
    doc = parseChatDocument(input);
  } catch {
    throw new ContentError(400, "Invalid rich text.");
  }
  if (JSON.stringify(doc).length > 100000)
    throw new ContentError(400, "This content is too large.");
  return doc;
}
export function imageIds(doc: ChatNode): string[] {
  return [
    ...(doc.type === "image" ? [doc.attrs!.src!.split("/").at(-1)!] : []),
    ...(doc.content ?? []).flatMap(imageIds),
  ];
}
export async function requireTicket(c: Query, ticketId: string, uid: string) {
  const row = (
    await c.query(
      `SELECT t.*,tm.role FROM sprint_tickets t JOIN team_members tm ON tm.team_id=t.team_id AND tm.user_id=$2 WHERE t.id=$1`,
      [ticketId, uid],
    )
  ).rows[0];
  if (!row) throw new ContentError(404, "Ticket not found.");
  return row;
}
async function canRead(c: Query, row: Record<string, unknown>, uid: string) {
  if (row.ticket_id) {
    await requireTicket(c, String(row.ticket_id), uid);
    return;
  }
  if (row.conversation_id) {
    const result = await c.query(
      `SELECT 1 FROM conversations c WHERE c.id=$1 AND ((c.kind='direct' AND EXISTS(SELECT 1 FROM conversation_members cm WHERE cm.conversation_id=c.id AND cm.user_id=$2)) OR (c.kind='team' AND EXISTS(SELECT 1 FROM team_members tm WHERE tm.team_id=c.team_id AND tm.user_id=$2)))`,
      [row.conversation_id, uid],
    );
    if (!result.rowCount) throw new ContentError(404, "Image not found.");
    return;
  }
  if (row.uploaded_by !== uid) throw new ContentError(404, "Image not found.");
}
/** Validate every reference, and bind private draft images only to the approved destination. */
export async function claimImageReferences(
  c: Query,
  uid: string,
  doc: ChatDocument | null | undefined,
  target: { ticketId?: string; conversationId?: string } = {},
) {
  const ids = [...new Set(doc ? imageIds(doc) : [])];
  if (ids.length > 8)
    throw new ContentError(
      400,
      "Use at most eight images per message or description.",
    );
  for (const id of ids) {
    const row = (
      await c.query(
        "SELECT id,uploaded_by,ticket_id,conversation_id FROM content_images WHERE id=$1 FOR UPDATE",
        [id],
      )
    ).rows[0];
    if (!row) throw new ContentError(400, "An image is no longer available.");
    await canRead(c, row, uid);
    if (target.ticketId || target.conversationId) {
      const key = target.ticketId ? "ticket_id" : "conversation_id",
        value = target.ticketId ?? target.conversationId;
      if (row.ticket_id || row.conversation_id) {
        if (row[key] !== value)
          throw new ContentError(
            403,
            "Upload this image into this conversation or ticket before sharing it.",
          );
      } else {
        if (row.uploaded_by !== uid)
          throw new ContentError(403, "This image belongs to someone else.");
        await c.query(`UPDATE content_images SET ${key}=$2 WHERE id=$1`, [
          id,
          value,
        ]);
      }
    }
  }
}
/** Only current attachments are forwarded; every read rechecks the caller's access. */
export async function modelImageParts(uid: string, doc?: ChatDocument | null) {
  const ids = [...new Set(doc ? imageIds(doc) : [])];
  if (ids.length > 4)
    throw new ContentError(
      400,
      "Attach at most four images to an Orb request.",
    );
  const parts: { type: "input_image"; image_url: string; detail: "auto" }[] =
    [];
  for (const id of ids) {
    const row = (
      await pool.query("SELECT * FROM content_images WHERE id=$1", [id])
    ).rows[0];
    if (!row) throw new ContentError(404, "Image not found.");
    await canRead(pool, row, uid);
    parts.push({
      type: "input_image",
      image_url: `data:${row.mime};base64,${row.bytes.toString("base64")}`,
      detail: "auto",
    });
  }
  return parts;
}
export async function validateImageAccess(uid: string, id: string) {
  const row = (
    await pool.query(
      "SELECT uploaded_by,ticket_id,conversation_id FROM content_images WHERE id=$1",
      [id],
    )
  ).rows[0];
  if (!row) throw new ContentError(404, "Image not found.");
  await canRead(pool, row, uid);
}
export async function contentImageRoutes(app: FastifyInstance) {
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ContentError)
      return reply.code(error.status).send({ error: error.message });
    if (error instanceof ZodError)
      return reply.code(400).send({ error: "Check the image destination." });
    const status =
      error && typeof error === "object" && "statusCode" in error
        ? error.statusCode
        : undefined;
    if (status === 413)
      return reply.code(413).send({ error: "Choose an image up to 5 MB." });
    if (status === 415)
      return reply
        .code(415)
        .send({ error: "Choose a PNG, JPEG, WebP or GIF image." });
    return reply
      .code(500)
      .send({ error: "Unable to load or upload this image." });
  });
  app.addContentTypeParser(
    ["image/png", "image/jpeg", "image/webp", "image/gif"],
    { parseAs: "buffer" },
    (_request, bytes, done) => done(null, bytes),
  );
  const actors = new WeakMap<object, string>();
  app.addHook("preHandler", async (request, reply) => {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(request.headers),
    });
    if (!session) return reply.code(401).send({ error: "Unauthorized" });
    if (
      request.method !== "GET" &&
      request.headers.origin !==
        (process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173")
    )
      return reply.code(403).send({ error: "Origin not allowed." });
    actors.set(request, session.user.id);
    reply.header("Cache-Control", "private, no-store");
  });
  app.post("/api/images", { bodyLimit: 5 * 1024 * 1024 }, async (request) => {
    const { ticketId, conversationId } = z
      .object({
        ticketId: z.string().uuid().optional(),
        conversationId: z.string().uuid().optional(),
      })
      .strict()
      .parse(request.query);
    if (ticketId && conversationId)
      throw new ContentError(400, "Choose one image destination.");
    const uid = actors.get(request)!,
      type = (request.headers["content-type"] ?? "").split(";")[0],
      bytes = request.body;
    if (!Buffer.isBuffer(bytes) || !bytes.length)
      throw new ContentError(400, "Choose an image up to 5 MB.");
    const valid =
      type === "image/png"
        ? bytes
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : type === "image/jpeg"
          ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
          : type === "image/webp"
            ? bytes.toString("ascii", 0, 4) === "RIFF" &&
              bytes.toString("ascii", 8, 12) === "WEBP"
            : type === "image/gif"
              ? ["GIF87a", "GIF89a"].includes(bytes.toString("ascii", 0, 6))
              : false;
    if (!valid)
      throw new ContentError(
        400,
        "Choose a valid PNG, JPEG, WebP or GIF image.",
      );
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `image-quota:${uid}`,
      ]);
      if (ticketId) await requireTicket(c, ticketId, uid);
      if (conversationId)
        await canRead(c, { conversation_id: conversationId }, uid);
      const quota = (
        await c.query(
          `SELECT count(*) FILTER(WHERE created_at>now()-interval '1 hour')::int AS recent,coalesce(sum(octet_length(bytes)),0)::bigint AS size FROM content_images WHERE uploaded_by=$1`,
          [uid],
        )
      ).rows[0];
      if (
        quota.recent >= 40 ||
        Number(quota.size) + bytes.length > 100 * 1024 * 1024
      )
        throw new ContentError(
          429,
          "Image upload limit reached. Try again later.",
        );
      const image = (
        await c.query(
          "INSERT INTO content_images(uploaded_by,ticket_id,conversation_id,mime,bytes) VALUES($1,$2,$3,$4,$5) RETURNING id",
          [uid, ticketId ?? null, conversationId ?? null, type, bytes],
        )
      ).rows[0];
      await c.query("COMMIT");
      return { id: image.id, src: `/api/images/${image.id}` };
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  });
  app.get<{ Params: { id: string } }>(
    "/api/images/:id",
    async (request, reply) => {
      const image = (
        await pool.query("SELECT * FROM content_images WHERE id=$1", [
          z.string().uuid().parse(request.params.id),
        ])
      ).rows[0];
      if (!image) throw new ContentError(404, "Image not found.");
      await canRead(pool, image, actors.get(request)!);
      return reply
        .header("Content-Type", image.mime)
        .header("X-Content-Type-Options", "nosniff")
        .header("Content-Disposition", "inline")
        .send(image.bytes);
    },
  );
}

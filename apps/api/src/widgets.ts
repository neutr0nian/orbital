import { pool } from "@teamspace/db";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance } from "fastify";
import { z, ZodError } from "zod";
import { auth } from "./auth.js";
const fields = z
  .object({
    title: z.string().trim().min(1).max(200),
    body: z.string().max(20000).default(""),
    date: z.iso.date().nullable().default(null),
    completed: z.boolean().default(false),
  })
  .strict();
export async function widgetRoutes(app: FastifyInstance) {
  app.setErrorHandler((e, _req, reply) => {
    if (e instanceof ZodError)
      return reply.code(400).send({ error: "Check the widget fields." });
    app.log.error(e);
    return reply.code(500).send({ error: "Unable to save widget data." });
  });
  app.addHook("preHandler", async (req, reply) => {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });
    if (!session)
      return reply.code(401).send({ error: "Sign in to use widgets." });
  });
  const uid = async (headers: Parameters<typeof fromNodeHeaders>[0]) =>
    (await auth.api.getSession({ headers: fromNodeHeaders(headers) }))!.user.id;
  const present = (r: Record<string, unknown>) => ({
    id: r.id,
    kind: r.kind,
    title: r.title,
    body: r.body,
    date: r.date,
    completed: r.completed === 1,
    revision: r.revision,
  });
  app.get("/api/widgets", async (req) => ({
    items: (
      await pool.query(
        "SELECT * FROM personal_widget_items WHERE user_id=$1 ORDER BY created_at DESC,id",
        [await uid(req.headers)],
      )
    ).rows.map(present),
  }));
  app.post("/api/widgets", async (req, reply) => {
    const input = fields
      .extend({ kind: z.enum(["todo", "note", "event"]) })
      .parse(req.body);
    if (input.kind === "event" && !input.date)
      return reply.code(400).send({ error: "An event date is required." });
    return present(
      (
        await pool.query(
          "INSERT INTO personal_widget_items(user_id,kind,title,body,date,completed) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
          [
            await uid(req.headers),
            input.kind,
            input.title,
            input.body,
            input.date,
            Number(input.completed),
          ],
        )
      ).rows[0],
    );
  });
  app.patch<{ Params: { id: string } }>(
    "/api/widgets/:id",
    async (req, reply) => {
      const key = z.uuid().parse(req.params.id);
      const { revision, ...input } = z
        .object({
          title: z.string().trim().min(1).max(200).optional(),
          body: z.string().max(20000).optional(),
          date: z.iso.date().nullable().optional(),
          completed: z.boolean().optional(),
        })
        .strict()
        .extend({ revision: z.number().int().positive() })
        .parse(req.body);
      const columns: Record<string, string> = {
        title: "title",
        body: "body",
        date: "date",
        completed: "completed",
      };
      const entries = Object.entries(input);
      if (!entries.length)
        return reply.code(400).send({ error: "No changes supplied." });
      const rows = await pool.query(
        `UPDATE personal_widget_items SET ${entries.map(([k], i) => `${columns[k]}=$${i + 4}`).join(",")},revision=revision+1,updated_at=now() WHERE id=$1 AND user_id=$2 AND revision=$3 AND (kind!='event' OR ($${entries.length + 4}::boolean = false)) RETURNING *`,
        [
          key,
          await uid(req.headers),
          revision,
          ...entries.map(([k, v]) => (k === "completed" ? Number(v) : v)),
          input.date === null,
        ],
      );
      if (!rows.rowCount)
        return reply.code(409).send({
          error: "This item changed or is unavailable. Refresh and try again.",
        });
      return present(rows.rows[0]);
    },
  );
  app.delete<{ Params: { id: string }; Querystring: { revision?: string } }>(
    "/api/widgets/:id",
    async (req, reply) => {
      const result = await pool.query(
        "DELETE FROM personal_widget_items WHERE id=$1 AND user_id=$2 AND revision=$3",
        [
          z.uuid().parse(req.params.id),
          await uid(req.headers),
          z.coerce.number().int().positive().parse(req.query.revision),
        ],
      );
      if (!result.rowCount)
        return reply.code(409).send({
          error: "This item changed or is unavailable. Refresh and try again.",
        });
      return { ok: true };
    },
  );
}

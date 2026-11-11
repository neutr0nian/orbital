import {
  sprintStatuses,
  versionStatuses,
  ticketTypes,
  ticketPriorities,
} from "@teamspace/shared";
import { pool, runTransaction } from "@teamspace/db";
import { chatDocumentText, ticketStatuses } from "@teamspace/shared";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { PoolClient } from "pg";
import { z, ZodError } from "zod";
import { auth } from "./auth.js";
import {
  claimImageReferences,
  ContentError,
  normalizeContent,
} from "./content-images.js";
export class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const id = z.string().uuid();
const actor = new WeakMap<FastifyRequest, string>();
const title = z.string().trim().min(1).max(200);
const sprintInput = z
  .object({
    name: title,
    goal: z.string().max(5000).default(""),
    startDate: z.iso.date(),
    durationDays: z.number().int().min(1).max(90).default(14),
    status: z.enum(sprintStatuses).default("planned"),
  })
  .strict();
const versionInput = z
  .object({
    name: title,
    description: z.string().max(5000).default(""),
    releaseDate: z.iso.date().nullable().default(null),
    status: z.enum(versionStatuses).default("unreleased"),
  })
  .strict();
const ticketInput = z
  .object({
    title,
    description: z.string().max(20000).default(""),
    descriptionContent: z.unknown().nullable().optional(),
    type: z.enum(ticketTypes).default("task"),
    status: z.enum(ticketStatuses).default("backlog"),
    priority: z.enum(ticketPriorities).default("medium"),
    points: z.number().int().min(0).max(100).nullable().default(null),
    assigneeId: z.string().min(1).max(200).nullable().default(null),
    sprintId: id.nullable().default(null),
    fixVersionId: id.nullable().default(null),
  })
  .strict();
const revision = z.number().int().positive();
const config = {
  tickets: {
    table: "sprint_tickets",
    schema: ticketInput,
    admin: false,
    columns: {
      title: "title",
      description: "description",
      descriptionContent: "description_content",
      type: "type",
      status: "status",
      priority: "priority",
      points: "points",
      assigneeId: "assignee_id",
      sprintId: "sprint_id",
      fixVersionId: "fix_version_id",
    },
  },
  sprints: {
    table: "sprints",
    schema: sprintInput,
    admin: true,
    columns: {
      name: "name",
      goal: "goal",
      startDate: "start_date",
      durationDays: "duration_days",
      status: "status",
    },
  },
  versions: {
    table: "fix_versions",
    schema: versionInput,
    admin: true,
    columns: {
      name: "name",
      description: "description",
      releaseDate: "release_date",
      status: "status",
    },
  },
} as const;
function camel(row: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()),
      value,
    ]),
  );
}
const transaction = <T>(work: (client: PoolClient) => Promise<T>) =>
  runTransaction(pool, work);
async function access(
  c: PoolClient,
  teamId: string,
  uid: string,
  admin = false,
) {
  await c.query("SELECT id FROM teams WHERE id=$1 FOR UPDATE", [teamId]);
  const row = (
    await c.query(
      "SELECT role FROM team_members WHERE team_id=$1 AND user_id=$2",
      [teamId, uid],
    )
  ).rows[0];
  if (!row) throw new Failure(404, "Team not found.");
  if (admin && row.role !== "admin")
    throw new Failure(
      403,
      "Only Team admins can manage sprints and fix versions.",
    );
}
async function validateLinks(
  c: PoolClient,
  teamId: string,
  input: Record<string, unknown>,
) {
  for (const [field, table] of [
    ["sprintId", "sprints"],
    ["fixVersionId", "fix_versions"],
  ] as const) {
    if (
      input[field] &&
      !(
        await c.query(`SELECT id FROM ${table} WHERE id=$1 AND team_id=$2`, [
          input[field],
          teamId,
        ])
      ).rowCount
    )
      throw new Failure(
        400,
        "Sprint and fix version must belong to this Team.",
      );
  }
  if (
    input.assigneeId &&
    !(
      await c.query(
        "SELECT 1 FROM team_members WHERE team_id=$1 AND user_id=$2",
        [teamId, input.assigneeId],
      )
    ).rowCount
  )
    throw new Failure(400, "Assignee must be a current Team member.");
}
// Shared by human CRUD and approved agent batches. This is the only ticket creation service.
export async function createSprintTicket(
  c: PoolClient,
  uid: string,
  teamId: string,
  body: unknown,
) {
  await access(c, id.parse(teamId), uid);
  const input = ticketInput.parse(body);
  const content = input.descriptionContent
    ? normalizeContent(input.descriptionContent)
    : null;
  if (content) input.description = chatDocumentText(content);
  if (input.description.length > 20000)
    throw new ContentError(400, "The description is too long.");
  await validateLinks(c, teamId, input);
  const created = camel(
    (
      await c.query(
        `INSERT INTO sprint_tickets (team_id,title,description,type,status,priority,points,assignee_id,sprint_id,fix_version_id,created_by,description_content) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [
          teamId,
          input.title,
          input.description,
          input.type,
          input.status,
          input.priority,
          input.points,
          input.assigneeId,
          input.sprintId,
          input.fixVersionId,
          uid,
          content ? JSON.stringify(content) : null,
        ],
      )
    ).rows[0],
  );
  await claimImageReferences(c, uid, content, { ticketId: String(created.id) });
  return created;
}
export async function sprintRoutes(app: FastifyInstance) {
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ContentError)
      return reply.code(error.status).send({ error: error.message });
    if (error instanceof ZodError)
      return reply.code(400).send({
        error: error.issues[0]?.message ?? "Check the supplied fields.",
      });
    if (error instanceof Failure)
      return reply.code(error.status).send({ error: error.message });
    if ((error as { code?: string }).code === "23505")
      return reply.code(409).send({
        error:
          "A fix version with that name or an active sprint already exists in this Team.",
      });
    request.log.error(error);
    return reply.code(500).send({ error: "Unable to update sprint work." });
  });
  app.addHook("preHandler", async (request, reply) => {
    if (
      request.method !== "GET" &&
      request.headers.origin !==
        (process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173")
    )
      return reply.code(403).send({ error: "Origin not allowed." });
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(request.headers),
    });
    if (!session) return reply.code(401).send({ error: "Unauthorized" });
    actor.set(request, session.user.id);
    reply.header("Cache-Control", "no-store");
  });
  app.get<{ Params: { teamId: string; id: string } }>(
    "/api/sprints/teams/:teamId/tickets/:id",
    async (request) =>
      transaction(async (c) => {
        const teamId = id.parse(request.params.teamId);
        await access(c, teamId, actor.get(request)!);
        const row = (
          await c.query(
            "SELECT * FROM sprint_tickets WHERE id=$1 AND team_id=$2",
            [id.parse(request.params.id), teamId],
          )
        ).rows[0];
        if (!row) throw new Failure(404, "Ticket not found.");
        return camel(row);
      }),
  );
  app.get<{ Querystring: { q?: string } }>(
    "/api/sprints/search",
    async (request) => {
      const q = z
        .string()
        .trim()
        .max(200)
        .parse(request.query.q ?? "");
      if (q.length < 2) return [];
      const term = "%" + q.replace(/[\\%_]/g, "\\$&") + "%";
      return (
        await pool.query(
          `SELECT t.id,t.number,t.title,t.team_id AS "teamId",team.name AS "teamName" FROM sprint_tickets t JOIN team_members tm ON tm.team_id=t.team_id AND tm.user_id=$1 JOIN teams team ON team.id=t.team_id WHERE t.title ILIKE $2 OR ('ORB-'||t.number) ILIKE $2 ORDER BY t.updated_at DESC,t.id LIMIT 20`,
          [actor.get(request)!, term],
        )
      ).rows;
    },
  );
  app.get(
    "/api/sprints/teams",
    async (request) =>
      (
        await pool.query(
          "SELECT t.id,t.name,tm.role FROM teams t JOIN team_members tm ON tm.team_id=t.id WHERE tm.user_id=$1 ORDER BY lower(t.name),t.id",
          [actor.get(request)!],
        )
      ).rows,
  );
  app.get<{ Params: { teamId: string } }>(
    "/api/sprints/teams/:teamId",
    async (request) =>
      transaction(async (c) => {
        const teamId = id.parse(request.params.teamId);
        await access(c, teamId, actor.get(request)!);
        return {
          sprints: (
            await c.query(
              "SELECT * FROM sprints WHERE team_id=$1 ORDER BY start_date DESC,id",
              [teamId],
            )
          ).rows.map(camel),
          versions: (
            await c.query(
              "SELECT * FROM fix_versions WHERE team_id=$1 ORDER BY created_at DESC,id",
              [teamId],
            )
          ).rows.map(camel),
          members: (
            await c.query(
              'SELECT u.id,u.name,u.email,u.image FROM "user" u JOIN team_members tm ON tm.user_id=u.id WHERE tm.team_id=$1 ORDER BY lower(u.name),u.id',
              [teamId],
            )
          ).rows,
        };
      }),
  );
  app.get<{
    Params: { teamId: string };
    Querystring: {
      q?: string;
      sprint?: string;
      status?: string;
      before?: string;
    };
  }>("/api/sprints/teams/:teamId/tickets", async (request) =>
    transaction(async (c) => {
      const teamId = id.parse(request.params.teamId);
      await access(c, teamId, actor.get(request)!);
      const input = z
        .object({
          q: z.string().max(200).default(""),
          sprint: z.union([id, z.literal("none")]).optional(),
          status: z.enum(ticketStatuses).optional(),
          before: z.coerce.number().int().positive().optional(),
        })
        .parse(request.query);
      const pattern = "%" + input.q.trim().replace(/[\\%_]/g, "\\$&") + "%";
      const args = [
        teamId,
        pattern,
        input.sprint ?? null,
        input.status ?? null,
        input.before ?? null,
      ];
      const where = `team_id=$1 AND (title ILIKE $2 OR ('ORB-'||number) ILIKE $2) AND ($3::text IS NULL OR ($3='none' AND sprint_id IS NULL) OR sprint_id::text=$3) AND ($4::text IS NULL OR status=$4)`;
      const rows = (
        await c.query(
          `SELECT * FROM sprint_tickets WHERE ${where} AND ($5::int IS NULL OR number<$5) ORDER BY number DESC LIMIT 101`,
          args,
        )
      ).rows;
      const total = (
        await c.query(
          `SELECT count(*)::int AS count FROM sprint_tickets WHERE ${where}`,
          args.slice(0, 4),
        )
      ).rows[0].count;
      return {
        items: rows.slice(0, 100).map(camel),
        nextCursor: rows.length > 100 ? rows[99].number : null,
        total,
      };
    }),
  );
  app.post<{ Params: { teamId: string } }>(
    "/api/sprints/teams/:teamId/tickets/bulk",
    async (request) =>
      transaction(async (c) => {
        const teamId = id.parse(request.params.teamId);
        await access(c, teamId, actor.get(request)!);
        const input = z
          .object({
            tickets: z
              .array(z.object({ id, revision }).strict())
              .min(1)
              .max(100),
            operation: z.enum(["update", "delete"]),
            changes: ticketInput
              .pick({
                sprintId: true,
                fixVersionId: true,
                status: true,
                assigneeId: true,
                priority: true,
              })
              .partial()
              .optional(),
          })
          .strict()
          .parse(request.body);
        if (
          new Set(input.tickets.map((t) => t.id)).size !== input.tickets.length
        )
          throw new Failure(400, "Duplicate tickets.");
        const rows = (
          await c.query(
            "SELECT id, revision FROM sprint_tickets WHERE team_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR UPDATE",
            [teamId, input.tickets.map((t) => t.id)],
          )
        ).rows;
        if (rows.length !== input.tickets.length)
          throw new Failure(404, "One or more tickets are unavailable.");
        if (
          rows.some(
            (row) =>
              input.tickets.find((t) => t.id === row.id)!.revision !==
              row.revision,
          )
        )
          throw new Failure(
            409,
            "A selected ticket changed. Refresh and select again.",
          );
        if (input.operation === "delete")
          await c.query(
            "DELETE FROM sprint_tickets WHERE team_id=$1 AND id=ANY($2::uuid[])",
            [teamId, input.tickets.map((t) => t.id)],
          );
        else {
          const entries = Object.entries(input.changes ?? {});
          if (!entries.length)
            throw new Failure(400, "Choose a field to update.");
          await validateLinks(c, teamId, input.changes!);
          const columns = config.tickets.columns as Record<string, string>;
          await c.query(
            `UPDATE sprint_tickets SET ${entries.map(([key], i) => `${columns[key]}=$${i + 3}`).join(",")}, revision=revision+1, updated_at=now() WHERE team_id=$1 AND id=ANY($2::uuid[])`,
            [
              teamId,
              input.tickets.map((t) => t.id),
              ...entries.map(([, value]) => value),
            ],
          );
        }
        return { affected: rows.length };
      }),
  );
  for (const kind of ["tickets", "sprints", "versions"] as const) {
    const cfg = config[kind];
    app.post<{ Params: { teamId: string } }>(
      `/api/sprints/teams/:teamId/${kind}`,
      async (request) =>
        transaction(async (c) => {
          const teamId = id.parse(request.params.teamId),
            uid = actor.get(request)!;
          if (kind === "tickets")
            return createSprintTicket(c, uid, teamId, request.body);
          await access(c, teamId, uid, cfg.admin);
          const input = cfg.schema.parse(request.body) as Record<
            string,
            unknown
          >;
          const entries = Object.entries(input);
          const columns = cfg.columns as Record<string, string>;
          const fields = ["team_id", ...entries.map(([key]) => columns[key])];
          const values = [teamId, ...entries.map(([, value]) => value)];
          return camel(
            (
              await c.query(
                `INSERT INTO ${cfg.table} (${fields.join(",")}) VALUES (${values.map((_, i) => `$${i + 1}`).join(",")}) RETURNING *`,
                values,
              )
            ).rows[0],
          );
        }),
    );
    app.patch<{ Params: { teamId: string; id: string } }>(
      `/api/sprints/teams/:teamId/${kind}/:id`,
      async (request) =>
        transaction(async (c) => {
          const teamId = id.parse(request.params.teamId),
            resource = id.parse(request.params.id);
          await access(c, teamId, actor.get(request)!, cfg.admin);
          const body = z.object({ revision }).passthrough().parse(request.body);
          const { revision: expected, ...changes } = body;
          const existing = (
            await c.query(
              `SELECT * FROM ${cfg.table} WHERE id=$1 AND team_id=$2`,
              [resource, teamId],
            )
          ).rows[0];
          if (!existing) throw new Failure(404, "Item not found.");
          if (existing.revision !== expected)
            throw new Failure(
              409,
              "This item changed. Reload it before saving again.",
            );
          const fields = cfg.columns as Record<string, string>;
          // Parse only the editable fields; unknown input is rejected by the strict schema.
          const current = Object.fromEntries(
            Object.keys(fields).map((key) => [key, existing[fields[key]]]),
          );
          if (
            kind === "tickets" &&
            changes.description !== undefined &&
            changes.description !== existing.description &&
            !("descriptionContent" in changes)
          )
            current.descriptionContent = null;
          const input = cfg.schema.parse({ ...current, ...changes }) as Record<
            string,
            unknown
          >;
          if (kind === "tickets") {
            const doc = input.descriptionContent
              ? normalizeContent(input.descriptionContent)
              : null;
            input.descriptionContent = doc ? JSON.stringify(doc) : null;
            if (doc) input.description = chatDocumentText(doc);
            if (String(input.description).length > 20000)
              throw new ContentError(400, "The description is too long.");
            await claimImageReferences(c, actor.get(request)!, doc, {
              ticketId: resource,
            });
          }
          if (kind === "tickets")
            await validateLinks(c, teamId, {
              ...input,
              assigneeId:
                input.assigneeId === existing.assignee_id
                  ? null
                  : input.assigneeId,
            });
          const entries = Object.entries(input);
          return camel(
            (
              await c.query(
                `UPDATE ${cfg.table} SET ${entries.map(([key], i) => `${fields[key]}=$${i + 3}`).join(",")},revision=revision+1,updated_at=now() WHERE id=$1 AND team_id=$2 RETURNING *`,
                [resource, teamId, ...entries.map(([, value]) => value)],
              )
            ).rows[0],
          );
        }),
    );
    app.delete<{
      Params: { teamId: string; id: string };
      Querystring: { revision?: string };
    }>(`/api/sprints/teams/:teamId/${kind}/:id`, async (request) =>
      transaction(async (c) => {
        const teamId = id.parse(request.params.teamId),
          resource = id.parse(request.params.id),
          expected = z.coerce
            .number()
            .int()
            .positive()
            .parse(request.query.revision);
        await access(c, teamId, actor.get(request)!, cfg.admin);
        const existing = (
          await c.query(
            `SELECT revision FROM ${cfg.table} WHERE id=$1 AND team_id=$2`,
            [resource, teamId],
          )
        ).rows[0];
        if (!existing) throw new Failure(404, "Item not found.");
        if (existing.revision !== expected)
          throw new Failure(
            409,
            "This item changed. Reload before deleting it.",
          );
        if (kind !== "tickets") {
          const column = kind === "sprints" ? "sprint_id" : "fix_version_id";
          await c.query(
            `UPDATE sprint_tickets SET ${column}=NULL,revision=revision+1,updated_at=now() WHERE ${column}=$1`,
            [resource],
          );
        }
        await c.query(`DELETE FROM ${cfg.table} WHERE id=$1 AND team_id=$2`, [
          resource,
          teamId,
        ]);
        return { ok: true };
      }),
    );
  }
}

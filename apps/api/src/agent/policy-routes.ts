import { pool } from "@teamspace/db";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance } from "fastify";
import { z, ZodError } from "zod";
import { auth } from "../auth.js";
import { AgentError } from "./context.js";
import { teamPolicy, teamPolicyInput } from "./guardrails.js";
export async function assistantPolicyRoutes(app: FastifyInstance) {
  app.setErrorHandler((error, _req, reply) =>
    reply
      .code(
        error instanceof AgentError
          ? error.status
          : error instanceof ZodError
            ? 400
            : 500,
      )
      .send({
        error:
          error instanceof AgentError
            ? error.message
            : "Unable to load or save Orb policy.",
      }),
  );
  const actors = new WeakMap<object, string>();
  app.addHook("preHandler", async (req, reply) => {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });
    if (!session) return reply.code(401).send({ error: "Unauthorized" });
    if (
      req.method !== "GET" &&
      req.headers.origin !== (process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173")
    )
      return reply.code(403).send({ error: "Origin not allowed." });
    actors.set(req, session.user.id);
    reply.header("Cache-Control", "no-store");
  });
  app.get<{ Params: { id: string } }>(
    "/api/chat/teams/:id/orb-policy",
    async (req) => {
      const teamId = z.uuid().parse(req.params.id);
      if (
        !(
          await pool.query(
            "SELECT 1 FROM team_members WHERE team_id=$1 AND user_id=$2",
            [teamId, actors.get(req)],
          )
        ).rowCount
      )
        throw new AgentError(404, "Team not found.");
      return teamPolicy(teamId);
    },
  );
  app.patch<{ Params: { id: string } }>(
    "/api/chat/teams/:id/orb-policy",
    async (req) => {
      const teamId = z.uuid().parse(req.params.id),
        uid = actors.get(req)!,
        { revision, ...input } = teamPolicyInput
          .extend({ revision: z.number().int().min(0) })
          .parse(req.body),
        c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query("SELECT id FROM teams WHERE id=$1 FOR UPDATE", [teamId]);
        if (
          !(
            await c.query(
              "SELECT 1 FROM team_members WHERE team_id=$1 AND user_id=$2 AND role='admin'",
              [teamId, uid],
            )
          ).rowCount
        )
          throw new AgentError(403, "Only Team admins can change Orb policy.");
        const current =
          (
            await c.query(
              "SELECT revision FROM assistant_team_policies WHERE team_id=$1",
              [teamId],
            )
          ).rows[0]?.revision ?? 0;
        if (current !== revision)
          throw new AgentError(
            409,
            "Orb policy changed. Reload before saving.",
          );
        await c.query(
          `INSERT INTO assistant_team_policies(team_id,enabled,allow_writes,allow_messages,allow_scheduling,revision,updated_by) VALUES($1,$2,$3,$4,$5,1,$6) ON CONFLICT(team_id) DO UPDATE SET enabled=$2,allow_writes=$3,allow_messages=$4,allow_scheduling=$5,revision=assistant_team_policies.revision+1,updated_by=$6,updated_at=now()`,
          [
            teamId,
            input.enabled,
            input.allowWrites,
            input.allowMessages,
            input.allowScheduling,
            uid,
          ],
        );
        await c.query(
          "INSERT INTO assistant_audit_events(actor_user_id,event,team_id,details,executor) VALUES($1,$2,$3,$4,'user')",
          [
            uid,
            "policy.updated",
            teamId,
            JSON.stringify({ revision: revision + 1, ...input }),
          ],
        );
        await c.query("COMMIT");
        return teamPolicy(teamId);
      } catch (error) {
        await c.query("ROLLBACK");
        throw error;
      } finally {
        c.release();
      }
    },
  );
}

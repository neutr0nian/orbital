import { pool } from "@teamspace/db";
import type { AgentRun } from "@teamspace/shared";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance } from "fastify";
import { z, ZodError } from "zod";
import { auth } from "../auth.js";
import { pageAccessSelect } from "../pages.js";
import { createSprintTicket, Failure } from "../sprints.js";
import {
  AgentError,
  pageContext,
  sprintContext,
  type PageSnapshot,
} from "./context.js";
import {
  authorizeAudience,
  authorizeTool,
  ORB_POLICY_VERSION,
  safeAnswer,
  sourceAccess,
  teamPolicy,
} from "./guardrails.js";
import { runHarness } from "./harness.js";
import { demoModel, openAIModel, proposal, type AgentModel } from "./model.js";
const runId = z.string().uuid();
const fields = `r.id,r.provider,r.model,r.prompt,r.page_id AS "pageId",r.team_id AS "teamId",r.sprint_id AS "sprintId",r.page_title AS "pageTitle",r.team_name AS "teamName",r.sprint_name AS "sprintName",r.status,r.draft,r.result,r.events,r.usage,r.error,r.revision,r.created_at AS "createdAt"`;
const visible = `r.user_id=$1 AND EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=$1 AND tm.team_id=r.team_id) AND NOT EXISTS(SELECT 1 FROM assistant_team_policies ap WHERE ap.team_id=r.team_id AND NOT ap.enabled) AND r.page_id IN (SELECT id FROM (${pageAccessSelect}) p WHERE role IS NOT NULL)`;
export function agentRoutes(
  snapshot: PageSnapshot,
  injectedModel?: AgentModel,
) {
  return async (app: FastifyInstance) => {
    const identity = new WeakMap<object, string>();
    const controllers = new Map<string, AbortController>();
    const jobs = new Set<Promise<void>>();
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
      identity.set(request, session.user.id);
      reply.header("Cache-Control", "no-store");
    });
    app.setErrorHandler((error, request, reply) => {
      if (error instanceof ZodError)
        return reply
          .code(400)
          .send({ error: error.issues[0]?.message ?? "Invalid request." });
      if (error instanceof AgentError || error instanceof Failure)
        return reply.code(error.status).send({ error: error.message });
      request.log.error(
        { name: error instanceof Error ? error.name : "Error" },
        "Assistant request failed",
      );
      return reply
        .code(500)
        .send({ error: "Unable to complete the assistant request." });
    });
    async function get(id: string, uid: string): Promise<AgentRun> {
      const row = (
        await pool.query(
          `SELECT ${fields} FROM agent_runs r WHERE ${visible} AND r.id=$2`,
          [uid, runId.parse(id)],
        )
      ).rows[0];
      if (!row) throw new AgentError(404, "Assistant run not found.");
      await sourceAccess(uid, [
        { kind: "page", id: row.pageId },
        { kind: "team", id: row.teamId },
      ]);
      return row;
    }
    app.get("/api/agent/options", async (request) => {
      const uid = identity.get(request)!;
      const pages = (
        await pool.query(
          `SELECT id,title FROM (${pageAccessSelect}) available WHERE role IS NOT NULL ORDER BY "updatedAt" DESC,id LIMIT 200`,
          [uid],
        )
      ).rows;
      const teams = (
        await pool.query(
          `SELECT t.id,t.name,coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'status',s.status) ORDER BY s.start_date DESC) FILTER(WHERE s.id IS NOT NULL),'[]'::jsonb) AS sprints FROM teams t JOIN team_members tm ON tm.team_id=t.id AND tm.user_id=$1 LEFT JOIN sprints s ON s.team_id=t.id AND s.status!='completed' GROUP BY t.id ORDER BY lower(t.name),t.id`,
          [uid],
        )
      ).rows;
      return {
        openaiConfigured: !!process.env.OPENAI_API_KEY || !!injectedModel,
        model: injectedModel?.name ?? openAIModel().name,
        pages,
        teams,
      };
    });
    app.get("/api/agent/runs", async (request) => {
      const uid = identity.get(request)!;
      await pool.query(
        `UPDATE agent_runs SET status='failed',error='The run was interrupted. Start a new draft; no tickets were created.',revision=revision+1 WHERE user_id=$1 AND status='running' AND updated_at<now()-interval '2 minutes'`,
        [uid],
      );
      return (
        await pool.query(
          `SELECT ${fields} FROM agent_runs r WHERE ${visible} ORDER BY created_at DESC,id DESC LIMIT 20`,
          [uid],
        )
      ).rows;
    });
    app.get<{ Params: { id: string } }>(
      "/api/agent/runs/:id",
      async (request) => get(request.params.id, identity.get(request)!),
    );
    app.post("/api/agent/runs", async (request, reply) => {
      const input = z
        .object({
          requestId: runId,
          pageId: runId,
          teamId: runId,
          sprintId: runId,
          prompt: z.string().trim().min(5).max(2000),
          count: z.number().int().min(1).max(8),
          provider: z.enum(["demo", "openai"]),
        })
        .strict()
        .parse(request.body);
      const uid = identity.get(request)!;
      const previous = (
        await pool.query(
          "SELECT id FROM agent_runs WHERE user_id=$1 AND request_id=$2",
          [uid, input.requestId],
        )
      ).rows[0];
      if (previous) return get(previous.id, uid);
      if (
        input.provider === "openai" &&
        !process.env.OPENAI_API_KEY &&
        !injectedModel
      )
        throw new AgentError(
          503,
          "OpenAI is not configured. Add a server-side API key or choose Demo mode.",
        );
      const page = await pageContext(snapshot, input.pageId, uid);
      const target = await sprintContext(input.teamId, input.sprintId, uid);
      await authorizeTool(
        { uid, context: {} },
        "create_ticket",
        { teamId: input.teamId },
        true,
      );
      await authorizeAudience(
        { uid, context: {} },
        "create_ticket",
        { teamId: input.teamId },
        [
          { kind: "page", id: input.pageId },
          { kind: "team", id: input.teamId },
        ],
      );
      if (!safeAnswer(input.prompt))
        throw new AgentError(
          400,
          "Remove credentials or private keys before sending this request.",
        );
      const selectedPolicy = await teamPolicy(input.teamId);
      if (!page.text.trim())
        throw new AgentError(
          400,
          "This Page is empty. Add a feature brief before drafting tickets.",
        );
      const model =
        input.provider === "demo"
          ? demoModel
          : (injectedModel ?? openAIModel());
      const c = await pool.connect();
      let id: string;
      try {
        await c.query("BEGIN");
        await c.query(
          "SELECT pg_advisory_xact_lock(hashtext('orbital-agent-admission'))",
        );
        const duplicate = (
          await c.query(
            "SELECT id FROM agent_runs WHERE user_id=$1 AND request_id=$2",
            [uid, input.requestId],
          )
        ).rows[0];
        if (duplicate) {
          await c.query("COMMIT");
          return get(duplicate.id, uid);
        }
        const busy = await c.query(
          "SELECT 1 FROM agent_runs WHERE status='running' AND updated_at>now()-interval '2 minutes' AND user_id=$1",
          [uid],
        );
        const global = await c.query(
          "SELECT count(*)::int AS count FROM agent_runs WHERE status='running' AND updated_at>now()-interval '2 minutes'",
        );
        const budget = await c.query(
          "SELECT count(*)::int AS count FROM agent_runs WHERE user_id=$1 AND provider='openai' AND created_at>now()-interval '1 hour'",
          [uid],
        );
        if (busy.rowCount || global.rows[0].count >= 3)
          throw new AgentError(
            429,
            "An assistant run is already in progress. Wait or cancel it first.",
          );
        if (input.provider === "openai" && budget.rows[0].count >= 10)
          throw new AgentError(
            429,
            "Hourly assistant run limit reached. Try again later.",
          );
        id = (
          await c.query(
            `INSERT INTO agent_runs (user_id,request_id,page_id,team_id,sprint_id,page_title,team_name,sprint_name,source_hash,provider,model,prompt,events) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
            [
              uid,
              input.requestId,
              input.pageId,
              input.teamId,
              input.sprintId,
              page.title,
              target.teamName,
              target.sprintName,
              page.hash,
              input.provider,
              model.name,
              input.prompt,
              JSON.stringify([
                {
                  label:
                    input.provider === "demo"
                      ? "Scripted demo started — no model request"
                      : "OpenAI draft started",
                  at: new Date().toISOString(),
                  policyVersion: ORB_POLICY_VERSION,
                  policyRevision: selectedPolicy.revision,
                },
              ]),
            ],
          )
        ).rows[0].id;
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
      const run = await get(id!, uid);
      const controller = new AbortController();
      controllers.set(id!, controller);
      const timeout = setTimeout(() => controller.abort(), 90000);
      const job = runHarness(
        run,
        input.count,
        model,
        snapshot,
        uid,
        controller.signal,
      )
        .catch(async (error) => {
          const message =
            error instanceof ZodError
              ? "The assistant returned an invalid draft. No tickets were created."
              : controller.signal.aborted
                ? "The assistant run timed out or was cancelled. No tickets were created."
                : error instanceof Error
                  ? error.message
                  : "The assistant run failed. No tickets were created.";
          await pool.query(
            `UPDATE agent_runs SET status='failed',error=$2,revision=revision+1,updated_at=now() WHERE id=$1 AND status='running'`,
            [id, message.slice(0, 500)],
          );
        })
        .finally(() => {
          clearTimeout(timeout);
          controllers.delete(id!);
          jobs.delete(job);
        });
      jobs.add(job);
      return reply.code(202).send(run);
    });
    app.post<{ Params: { id: string } }>(
      "/api/agent/runs/:id/cancel",
      async (request) => {
        const id = runId.parse(request.params.id),
          uid = identity.get(request)!;
        const result = await pool.query(
          `UPDATE agent_runs SET status='cancelled',revision=revision+1,updated_at=now(),events=events||$3::jsonb WHERE id=$1 AND user_id=$2 AND status IN ('running','awaiting_approval') RETURNING id`,
          [
            id,
            uid,
            JSON.stringify([
              {
                label: "Cancelled — no tickets created",
                at: new Date().toISOString(),
              },
            ]),
          ],
        );
        controllers.get(id)?.abort();
        if (!result.rowCount)
          throw new AgentError(409, "This run is no longer cancellable.");
        return { ok: true };
      },
    );
    app.post<{ Params: { id: string } }>(
      "/api/agent/runs/:id/approve",
      async (request) => {
        const id = runId.parse(request.params.id),
          uid = identity.get(request)!;
        const input = proposal
          .extend({ revision: z.number().int().positive() })
          .strict()
          .parse(request.body);
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          const raw = (
            await c.query(
              "SELECT * FROM agent_runs WHERE id=$1 AND user_id=$2 FOR UPDATE",
              [id, uid],
            )
          ).rows[0];
          if (!raw) throw new AgentError(404, "Assistant run not found.");
          // Re-authorize even idempotent retries. Completed responses never replay writes.
          await c.query("SELECT id FROM teams WHERE id=$1 FOR UPDATE", [
            raw.team_id,
          ]);
          const target = await sprintContext(
            raw.team_id,
            raw.sprint_id,
            uid,
            c,
          );
          const page = await pageContext(snapshot, raw.page_id, uid);
          if (raw.status === "completed") {
            await c.query("COMMIT");
            return get(id, uid);
          }
          if (raw.status !== "awaiting_approval")
            throw new AgentError(409, "Only a reviewed draft can be approved.");
          if (raw.revision !== input.revision)
            throw new AgentError(
              409,
              "This draft changed. Reload it before approving.",
            );
          if (raw.source_hash !== page.hash)
            throw new AgentError(
              409,
              "The source Page changed. Generate a new draft before approval.",
            );
          const policy = await teamPolicy(raw.team_id);
          if (
            raw.events?.[0]?.policyVersion !== ORB_POLICY_VERSION ||
            raw.events?.[0]?.policyRevision !== policy.revision
          )
            throw new AgentError(
              409,
              "Orb policy changed. Generate a new draft before approval.",
            );
          await authorizeTool(
            { uid, context: {} },
            "create_ticket",
            { teamId: raw.team_id },
            true,
          );
          await authorizeAudience(
            { uid, context: {} },
            "create_ticket",
            { teamId: raw.team_id },
            [
              { kind: "page", id: raw.page_id },
              { kind: "team", id: raw.team_id },
            ],
          );
          if (!safeAnswer(JSON.stringify(input.tickets)))
            throw new AgentError(
              400,
              "Ticket drafts cannot include credentials or private keys.",
            );
          await c.query(
            "INSERT INTO assistant_audit_events(actor_user_id,event,team_id,executor,details) VALUES($1,'batch.approved',$2,'user',$3)",
            [
              uid,
              raw.team_id,
              JSON.stringify({
                runId: id,
                policyVersion: ORB_POLICY_VERSION,
                count: input.tickets.length,
              }),
            ],
          );
          const result = [];
          for (const ticket of input.tickets) {
            const created = await createSprintTicket(c, uid, raw.team_id, {
              ...ticket,
              status: "planned",
              sprintId: raw.sprint_id,
            });
            result.push({
              id: created.id,
              number: created.number,
              title: created.title,
            });
          }
          await c.query(
            `UPDATE agent_runs SET status='completed',draft=$2,result=$3,revision=revision+1,updated_at=now(),events=events||$4::jsonb WHERE id=$1`,
            [
              id,
              JSON.stringify(input.tickets),
              JSON.stringify(result),
              JSON.stringify([
                {
                  label: `Approved and created ${result.length} tickets in ${target.sprintName}`,
                  at: new Date().toISOString(),
                },
              ]),
            ],
          );
          await c.query("COMMIT");
          return get(id, uid);
        } catch (e) {
          await c.query("ROLLBACK");
          throw e;
        } finally {
          c.release();
        }
      },
    );
    app.addHook("onClose", async () => {
      for (const c of controllers.values()) c.abort();
      await Promise.allSettled([...jobs]);
    });
  };
}

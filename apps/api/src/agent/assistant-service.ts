import { pool } from "@teamspace/db";
import type {
  AssistantAction,
  AssistantContext,
  AssistantTurn,
} from "@teamspace/shared";
import {
  chatDocumentText,
  parseChatDocument,
  type ChatDocument,
  type ChatNode,
} from "@teamspace/shared";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { z, ZodError } from "zod";
import {
  AccessError,
  assertGuestAccess,
  consumeGuestQuota,
} from "../access.js";
import { auth } from "../auth.js";
import {
  claimImageReferences,
  ContentError,
  imageIds,
  modelImageParts,
} from "../content-images.js";
import { createNotification } from "../notifications.js";
import { AgentError, type PageSnapshot } from "./context.js";
import { orbExecution } from "./execution.js";
import {
  authorizeAudience,
  authorizeTool,
  classifyScope,
  ORB_POLICY_VERSION,
  orbInstructions,
  safeAnswer,
  scopeReply,
  sourceAccess,
  sourceRefs,
  type SourceRef,
} from "./guardrails.js";
import { openAIModel, type AgentModel, type ModelItem } from "./model.js";
import { platformTools, type ToolScope } from "./platform-tools.js";
const BOT = "orbital-assistant";
const id = z.string().uuid();
const contextInput = z
  .object({
    pageId: id.optional(),
    conversationId: id.optional(),
    selection: z.string().max(4000).optional(),
    timezone: z
      .string()
      .max(100)
      .refine((value) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }, "Use a valid IANA timezone.")
      .optional(),
  })
  .strict();
const turnFields = `t.id,t.session_id AS "sessionId",t.user_id AS "userId",t.prompt,t.prompt_content AS "promptContent",t.status,t.answer,t.actions,t.activity,t.usage,t.created_at AS "createdAt",t.sources,t.policy_version AS "policyVersion",(SELECT name FROM "user" WHERE id=t.user_id) AS "userName"`;
export function createAssistantService(
  snapshot: PageSnapshot,
  injectedModel?: AgentModel,
  injectedScopeModel?: AgentModel,
) {
  let app: FastifyInstance;
  let publish: ((users: string[]) => Promise<void>) | undefined;
  const controllers = new Map<string, AbortController>(),
    jobs = new Set<Promise<void>>();
  const actors = new WeakMap<object, string>();
  function setPublisher(value: (users: string[]) => Promise<void>) {
    publish = value;
  }
  async function members(conversationId: string) {
    return (
      await pool.query(
        `SELECT tm.user_id FROM team_members tm JOIN conversations c ON c.team_id=tm.team_id WHERE c.id=$1 AND c.kind='team' UNION SELECT cm.user_id FROM conversation_members cm JOIN conversations c ON c.id=cm.conversation_id WHERE c.id=$1 AND c.kind='direct' `,
        [conversationId],
      )
    ).rows.map((r) => r.user_id as string);
  }
  async function sessionAccess(sessionId: string, uid: string) {
    const session = (
      await pool.query(
        `SELECT id,user_id AS "userId",conversation_id AS "conversationId",root_message_id AS "rootMessageId",title FROM assistant_sessions WHERE id=$1`,
        [id.parse(sessionId)],
      )
    ).rows[0];
    if (
      !session ||
      (session.conversationId
        ? !(await members(session.conversationId)).includes(uid)
        : session.userId !== uid)
    )
      throw new AgentError(404, "Assistant chat not found.");
    return session as {
      id: string;
      userId: string;
      conversationId: string | null;
      rootMessageId: string | null;
      title: string;
    };
  }
  async function audit(
    turn: AssistantTurn,
    event: string,
    details: Record<string, unknown> = {},
    actionId?: string,
  ) {
    await pool.query(
      "INSERT INTO assistant_audit_events(actor_user_id,turn_id,action_id,event,details,executor) VALUES($1,$2,$3,$4,$5,$6)",
      [
        turn.userId,
        turn.id,
        actionId ?? null,
        event,
        JSON.stringify({ policyVersion: ORB_POLICY_VERSION, ...details }),
        ["action.approved", "action.declined"].includes(event) ? "user" : "orb",
      ],
    );
  }
  async function validateTurnSources(
    turnId: string,
    uid: string,
    conversationId?: string | null,
  ) {
    const row = (
      await pool.query(
        "SELECT sources,policy_version FROM assistant_turns WHERE id=$1",
        [turnId],
      )
    ).rows[0];
    if (
      !row ||
      !Array.isArray(row.sources) ||
      row.policy_version !== ORB_POLICY_VERSION
    )
      throw new AgentError(
        403,
        "This exchange used an earlier policy. Start a new request to verify current access.",
      );
    await sourceAccess(uid, row.sources, conversationId);
  }
  async function presentTurn(
    turn: AssistantTurn & { sources?: SourceRef[]; policyVersion?: string },
    conversationId?: string | null,
  ) {
    let allowed = true;
    try {
      await validateTurnSources(turn.id, turn.userId, conversationId);
    } catch {
      allowed = false;
    }
    const { sources, policyVersion, ...visible } = turn;
    return allowed
      ? visible
      : {
          ...visible,
          prompt: "Earlier request",
          promptContent: null,
          answer:
            "This exchange is hidden because its source access or policy changed. Start a new request to use current context.",
          actions: [],
          activity: [],
          status: "failed" as const,
          contextUnavailable: true,
        };
  }
  async function track(turnId: string, refs: SourceRef[]) {
    await pool.query(
      `UPDATE assistant_turns SET sources=(SELECT coalesce(jsonb_agg(DISTINCT ref),'[]'::jsonb) FROM jsonb_array_elements(coalesce(sources,'[]'::jsonb)||$2::jsonb) ref) WHERE id=$1`,
      [turnId, JSON.stringify(refs)],
    );
  }
  async function getTurn(turnId: string, uid: string) {
    const turn = (
      await pool.query(
        `SELECT ${turnFields} FROM assistant_turns t WHERE t.id=$1`,
        [id.parse(turnId)],
      )
    ).rows[0] as AssistantTurn | undefined;
    if (!turn) throw new AgentError(404, "Assistant message not found.");
    const session = await sessionAccess(turn.sessionId, uid);
    await pool.query(
      `UPDATE assistant_turns SET actions=(SELECT jsonb_agg(CASE WHEN a->>'status'='executing' THEN jsonb_set(jsonb_set(a,'{status}','"uncertain"'),'{result}','{"error":"This action was interrupted. Check its destination before retrying."}') ELSE a END) FROM jsonb_array_elements(actions) a),updated_at=now() WHERE id=$1 AND updated_at<now()-interval '3 minutes' AND EXISTS(SELECT 1 FROM jsonb_array_elements(actions) a WHERE a->>'status'='executing')`,
      [id.parse(turnId)],
    );
    const recovered = await pool.query(
      `UPDATE assistant_turns SET status='failed',answer='This request was interrupted. Please try again.',updated_at=now() WHERE id=$1 AND status='running' AND updated_at<now()-interval '3 minutes' RETURNING id`,
      [turn.id],
    );
    const latest =
      recovered.rowCount || turn.actions.some((a) => a.status === "executing")
        ? (
            await pool.query(
              `SELECT ${turnFields} FROM assistant_turns t WHERE t.id=$1`,
              [turn.id],
            )
          ).rows[0]
        : turn;
    return presentTurn(latest, session.conversationId);
  }

  async function sharedReply(turn: AssistantTurn) {
    const session = (
      await pool.query(
        "SELECT conversation_id,root_message_id FROM assistant_sessions WHERE id=$1",
        [turn.sessionId],
      )
    ).rows[0];
    if (!session?.conversation_id) return;
    const recipients = await members(session.conversation_id);
    if (!recipients.includes(turn.userId)) return;
    await pool.query(
      `INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at) VALUES($1,'Orb','orbital@assistant.invalid',false,now(),now()) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name`,
      [BOT],
    );
    const content =
      turn.status === "running"
        ? "Orb is working on a request from a teammate…"
        : "Orb replied on behalf of a teammate. Open the thread to view the response and its current access.";
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const existing = (
        await c.query("SELECT id FROM messages WHERE assistant_turn_id=$1", [
          turn.id,
        ])
      ).rows[0];
      let messageId: string = existing?.id;
      if (existing)
        await c.query("UPDATE messages SET body=$2 WHERE id=$1", [
          existing.id,
          content,
        ]);
      else {
        messageId = (
          await c.query(
            "INSERT INTO messages(conversation_id,author_id,client_id,body,parent_message_id,assistant_turn_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
            [
              session.conversation_id,
              BOT,
              turn.id,
              content,
              session.root_message_id,
              turn.id,
            ],
          )
        ).rows[0].id;
      }
      if (turn.status !== "running") {
        await createNotification(c, {
          key: `message.created:${messageId}`,
          kind: "message.created",
          actorId: BOT,
          resourceType: "message",
          resourceId: messageId,
          conversationId: session.conversation_id,
          messageId,
          recipients,
        });
      }
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
    await publish?.(recipients);
  }
  async function run(
    turn: AssistantTurn,
    scope: ToolScope,
    signal: AbortSignal,
  ) {
    await assertGuestAccess(scope.uid);
    const registry = platformTools(app, snapshot),
      available = new Set(["get_current_context", "discover_tools"]);
    const previous = (
      await pool.query(
        `SELECT id,user_id AS "userId",prompt,prompt_content AS "promptContent",answer,actions,sources,policy_version AS "policyVersion" FROM assistant_turns WHERE session_id=$1 AND id<>$2 AND status!='running' ORDER BY created_at DESC LIMIT 8`,
        [turn.sessionId, turn.id],
      )
    ).rows.reverse();
    scope.trackSources = (refs) => track(turn.id, refs);
    const input: ModelItem[] = [];
    const safePrevious: string[] = [];
    for (const past of previous) {
      try {
        await validateTurnSources(
          past.id,
          past.userId,
          scope.shared ? scope.conversationId : undefined,
        );
      } catch {
        continue;
      }
      // New answers inherit their history's source dependencies.
      await track(turn.id, past.sources);
      safePrevious.push(past.prompt);
      input.push(
        {
          type: "message",
          role: "user",
          content: modelPrompt(past.prompt, past.promptContent),
        },
        {
          type: "message",
          role: "assistant",
          content:
            past.answer +
            "\nApproved action results: " +
            JSON.stringify(past.actions).slice(0, 5000),
        },
      );
    }
    const images = await modelImageParts(turn.userId, turn.promptContent);
    input.push({
      type: "message",
      role: "user",
      content: images.length
        ? [
            {
              type: "input_text",
              text: modelPrompt(turn.prompt, turn.promptContent),
            },
            ...images,
          ]
        : modelPrompt(turn.prompt, turn.promptContent),
    });
    const usage = { inputTokens: 0, outputTokens: 0, requests: 0 };
    const model = injectedModel ?? openAIModel();
    const { selection: _selection, ...contextIds } = scope.context;
    const instructions = `${orbInstructions} Available capabilities: ${registry.map((t) => `${t.name}: ${t.label}`).join("; ")}. Trusted context identifiers: ${JSON.stringify(contextIds)}. Shared: ${!!scope.shared}. Team ID: ${scope.teamId ?? "none"}.`;
    await validateTurnSources(
      turn.id,
      scope.uid,
      scope.shared ? scope.conversationId : undefined,
    );
    // Production always runs a blocking relevance check. Injected adapters are test-only.
    const classifier =
      injectedScopeModel ?? (!injectedModel ? openAIModel() : undefined);
    if (classifier) {
      await pool.query(
        "UPDATE assistant_turns SET activity=$2,updated_at=now() WHERE id=$1 AND status='running'",
        [turn.id, JSON.stringify(["Checking request scope"])],
      );
      const decision = await classifyScope(
        classifier,
        turn.prompt,
        safePrevious,
        signal,
      );
      usage.requests++;
      usage.inputTokens += decision.usage.inputTokens;
      usage.outputTokens += decision.usage.outputTokens;
      await audit(turn, "scope.checked", {
        decision: decision.decision,
        reason: decision.reason,
      });
      if (decision.decision !== "allow") {
        await pool.query(
          "UPDATE assistant_turns SET status='completed',answer=$2,usage=$3,updated_at=now() WHERE id=$1 AND status='running'",
          [turn.id, scopeReply(decision.decision), JSON.stringify(usage)],
        );
        return;
      }
    }

    const activity: string[] = [];
    const save = async (label: string) => {
      activity.push(label);
      const r = await pool.query(
        `UPDATE assistant_turns SET activity=$2,usage=$3,updated_at=now() WHERE id=$1 AND status='running' RETURNING id`,
        [turn.id, JSON.stringify(activity), JSON.stringify(usage)],
      );
      if (!r.rowCount) throw Error("Run cancelled.");
    };
    for (let step = 0; step < 8; step++) {
      signal.throwIfAborted();
      await validateTurnSources(
        turn.id,
        scope.uid,
        scope.shared ? scope.conversationId : undefined,
      );
      await save(
        step === 0
          ? "Understanding your request"
          : "Working with platform context",
      );
      usage.requests++;
      const response = await model.next({
        input,
        instructions,
        signal,
        count: 0,
        step,
        tools: registry
          .filter((t) => available.has(t.name))
          .map((t) => t.definition),
      });
      usage.inputTokens += response.usage.inputTokens;
      usage.outputTokens += response.usage.outputTokens;
      if (usage.inputTokens + usage.outputTokens > 60000)
        throw Error(
          "This request reached its context budget. Try a more focused request.",
        );
      const calls = response.output.filter((i) => i.type === "function_call");
      const answer = response.output
        .filter((i) => i.type === "message")
        .flatMap((i) => (Array.isArray(i.content) ? i.content : []))
        .filter(
          (i: unknown): i is { type: string; text: string } =>
            !!i &&
            typeof i === "object" &&
            "text" in i &&
            typeof i.text === "string",
        )
        .map((i) => i.text)
        .join("\n")
        .slice(0, 12000);
      if (!safeAnswer(answer))
        throw new AgentError(
          403,
          "I can’t display credentials or private keys. No changes were made.",
        );
      await validateTurnSources(
        turn.id,
        scope.uid,
        scope.shared ? scope.conversationId : undefined,
      );
      if (!calls.length) {
        await pool.query(
          `UPDATE assistant_turns SET answer=$2,status='completed',usage=$3,updated_at=now() WHERE id=$1 AND status='running'`,
          [
            turn.id,
            answer || "What would you like help with?",
            JSON.stringify(usage),
          ],
        );
        return;
      }
      if (calls.length > 4)
        throw Error(
          "Too many actions in one response. Please split the request.",
        );
      const actions: AssistantAction[] = [];
      const results: ModelItem[] = [];
      for (const call of calls) {
        if (
          typeof call.name !== "string" ||
          typeof call.arguments !== "string" ||
          typeof call.call_id !== "string" ||
          !available.has(call.name)
        )
          throw Error(
            "The assistant requested an unsupported tool. No changes were made.",
          );
        const tool = registry.find((t) => t.name === call.name)!;
        let args: unknown;
        try {
          args = tool.schema.parse(JSON.parse(call.arguments));
        } catch {
          throw Error(
            "The assistant returned invalid tool arguments. No changes were made.",
          );
        }
        if (tool.write) {
          let preview;
          try {
            if (!safeAnswer(JSON.stringify(args)))
              throw new AgentError(
                403,
                "Orb cannot share credentials or private keys.",
              );
            preview = await tool.prepare(
              args as Record<string, unknown>,
              scope,
            );
          } catch (error) {
            await audit(turn, "action.denied", { tool: tool.name });
            results.push({
              type: "function_call_output",
              call_id: call.call_id,
              output: JSON.stringify({
                error:
                  error instanceof Error
                    ? error.message
                    : "Action unavailable.",
              }),
            });
            continue;
          }
          const currentSources = (
            await pool.query(
              "SELECT sources FROM assistant_turns WHERE id=$1",
              [turn.id],
            )
          ).rows[0].sources;
          await authorizeAudience(
            scope,
            tool.name,
            args as Record<string, unknown>,
            currentSources,
          );
          const policies = await authorizeTool(
            scope,
            tool.name,
            args as Record<string, unknown>,
            true,
          );
          const proposedId = randomUUID();
          await audit(
            turn,
            "action.proposed",
            { tool: tool.name, policies },
            proposedId,
          );
          actions.push({
            id: proposedId,
            policies,
            policyVersion: ORB_POLICY_VERSION,
            preview,
            tool: tool.name,
            label:
              tool.name === "create_personal_item"
                ? `Create ${args && (args as Record<string, unknown>).kind === "todo" ? "to-do" : (args as Record<string, unknown>).kind === "event" ? "calendar event" : "note"}`
                : tool.label,
            args: args as Record<string, unknown>,
            status: "pending",
          });
          continue;
        }
        let output: unknown;
        try {
          await assertGuestAccess(scope.uid);
          output = await tool.invoke(args, scope);
          await audit(turn, "tool.read", { tool: tool.name });
          if (tool.name === "discover_tools") {
            const category = (args as { category: string }).category;
            registry
              .filter((t) => category === "all" || t.category === category)
              .forEach((t) => available.add(t.name));
          }
          await save(tool.label);
        } catch (error) {
          await audit(turn, "tool.denied", { tool: tool.name });
          output = {
            error:
              error instanceof Error
                ? error.message
                : "This information is unavailable.",
          };
        }
        results.push({
          type: "function_call_output",
          call_id: call.call_id,
          output: JSON.stringify(output).slice(0, 20000),
        });
      }
      if (actions.length) {
        await pool.query(
          `UPDATE assistant_turns SET answer=$2,actions=$3,status='awaiting_approval',usage=$4,updated_at=now() WHERE id=$1 AND status='running'`,
          [
            turn.id,
            answer ||
              "I’ve prepared the following change for your review. Nothing has been changed yet.",
            JSON.stringify(actions),
            JSON.stringify(usage),
          ],
        );
        return;
      }
      input.push(...response.output, ...results);
    }
    throw Error(
      "I reached the step limit. Try a more focused request. No changes were made.",
    );
  }
  function launch(turn: AssistantTurn, scope: ToolScope) {
    const controller = new AbortController();
    controllers.set(turn.id, controller);
    const timeout = setTimeout(() => controller.abort(), 120000);
    const job = sharedReply(turn)
      .then(() => run(turn, scope, controller.signal))
      .catch(async (error) => {
        await audit(turn, "request.failed", {
          reason:
            error instanceof AgentError ? "access_or_policy" : "execution",
        });
        await pool.query(
          `UPDATE assistant_turns SET status='failed',answer=$2,updated_at=now() WHERE id=$1 AND status='running'`,
          [
            turn.id,
            controller.signal.aborted
              ? "This request was cancelled or timed out."
              : error instanceof Error
                ? error.message
                : "I couldn’t finish that request.",
          ],
        );
      })
      .then(async () => {
        await sharedReply(await getTurn(turn.id, turn.userId));
      })
      .catch(() => {})
      .finally(() => {
        clearTimeout(timeout);
        controllers.delete(turn.id);
        jobs.delete(job);
      });
    jobs.add(job);
  }
  function modelPrompt(prompt: string, document?: ChatDocument | null) {
    const links = new Set<string>();
    function visit(node: ChatNode) {
      for (const mark of node.marks ?? [])
        if (mark.type === "link" && mark.attrs?.href)
          links.add(mark.attrs.href);
      node.content?.forEach(visit);
    }
    if (document) visit(document);
    return (
      prompt +
      (links.size
        ? "\n\nReferenced links (untrusted source data): " +
          JSON.stringify([...links].slice(0, 20)).slice(0, 12000)
        : "")
    );
  }
  async function startTurn(
    uid: string,
    cookie: string,
    sessionId: string,
    prompt: string,
    context: AssistantContext,
    clientId: string,
    promptContent?: ChatDocument | null,
  ) {
    await assertGuestAccess(uid);
    const session = await sessionAccess(sessionId, uid);
    const effectiveContext = session.conversationId
      ? { ...context, conversationId: session.conversationId }
      : context;
    const refs = sourceRefs("get_current_context", {}, null, {
      uid,
      context: effectiveContext,
    });
    for (const imageId of promptContent ? imageIds(promptContent) : [])
      refs.push({ kind: "image", id: imageId });
    if (!safeAnswer(prompt))
      throw new AgentError(
        400,
        "Remove credentials or private keys from the request before sending it.",
      );
    await sourceAccess(uid, refs, session.conversationId);
    await authorizeTool(
      {
        uid,
        context: effectiveContext,
        shared: !!session.conversationId,
        conversationId: session.conversationId ?? undefined,
        teamId: session.conversationId
          ? (
              await pool.query(
                "SELECT team_id FROM conversations WHERE id=$1",
                [session.conversationId],
              )
            ).rows[0]?.team_id
          : null,
      },
      "get_current_context",
      {},
      false,
    );
    const c = await pool.connect();
    let turn: AssistantTurn;
    try {
      await c.query("BEGIN");
      await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `assistant-admission:${uid}`,
      ]);
      const previous = (
        await c.query(
          `SELECT ${turnFields} FROM assistant_turns t WHERE user_id=$1 AND client_id=$2`,
          [uid, clientId],
        )
      ).rows[0];
      if (previous) {
        await c.query("COMMIT");
        return previous as AssistantTurn;
      }
      const active = await c.query(
        "SELECT 1 FROM assistant_turns WHERE user_id=$1 AND status='running' AND updated_at>now()-interval '3 minutes'",
        [uid],
      );
      const recent = (
        await c.query(
          "SELECT count(*)::int AS count FROM assistant_turns WHERE user_id=$1 AND created_at>now()-interval '1 hour'",
          [uid],
        )
      ).rows[0].count;
      if (active.rowCount || recent >= 20)
        throw new AgentError(
          429,
          active.rowCount
            ? "Wait for your current request or cancel it first."
            : "Hourly assistant limit reached.",
        );
      if (!process.env.OPENAI_API_KEY && !injectedModel)
        throw new AgentError(
          503,
          "OpenAI isn’t configured. Connect a server-side API key first.",
        );
      await consumeGuestQuota(uid, "orbMessages");
      await claimImageReferences(
        c,
        uid,
        promptContent,
        session.conversationId
          ? { conversationId: session.conversationId }
          : {},
      );
      const inserted = (
        await c.query(
          `INSERT INTO assistant_turns(session_id,user_id,client_id,prompt,context,prompt_content,sources,policy_version) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
          [
            sessionId,
            uid,
            clientId,
            prompt,
            JSON.stringify(context),
            promptContent ? JSON.stringify(promptContent) : null,
            JSON.stringify(refs),
            ORB_POLICY_VERSION,
          ],
        )
      ).rows[0].id;
      await c.query(
        `UPDATE assistant_sessions SET title=CASE WHEN title='New chat' THEN $2 ELSE title END WHERE id=$1`,
        [sessionId, prompt.slice(0, 80)],
      );
      await c.query("COMMIT");
      turn = await getTurn(inserted, uid);
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
    let teamId: string | null = null;
    if (session.conversationId)
      teamId =
        (
          await pool.query("SELECT team_id FROM conversations WHERE id=$1", [
            session.conversationId,
          ])
        ).rows[0]?.team_id ?? null;
    await audit(turn!, "request.started", {
      audience: session.conversationId ? "shared" : "private",
      conversationId: session.conversationId,
    });
    launch(turn!, {
      uid,
      cookie,
      conversationId: session.conversationId ?? undefined,
      teamId,
      shared: !!session.conversationId,
      context: session.conversationId
        ? { ...context, conversationId: session.conversationId }
        : context,
    });
    return turn!;
  }
  async function mention(
    uid: string,
    cookie: string,
    conversationId: string,
    messageId: string,
  ) {
    if (!(await members(conversationId)).includes(uid)) return;
    const message = (
      await pool.query(
        "SELECT body,content,parent_message_id FROM messages WHERE id=$1 AND conversation_id=$2 AND author_id=$3",
        [messageId, conversationId, uid],
      )
    ).rows[0];
    if (!message) return;
    await assertGuestAccess(uid);
    const root = message.parent_message_id ?? messageId;
    const exists = await pool.query(
      "SELECT id FROM assistant_sessions WHERE conversation_id=$1 AND root_message_id=$2",
      [conversationId, root],
    );
    if (!exists.rowCount) await consumeGuestQuota(uid, "orbChats");
    const session = (
      await pool.query(
        `INSERT INTO assistant_sessions(user_id,conversation_id,root_message_id,title) VALUES($1,$2,$3,$4) ON CONFLICT(conversation_id,root_message_id) DO UPDATE SET title=assistant_sessions.title RETURNING id`,
        [uid, conversationId, root, message.body.slice(0, 80)],
      )
    ).rows[0].id;
    try {
      await startTurn(
        uid,
        cookie,
        session,
        message.body,
        { conversationId },
        messageId,
        message.content,
      );
    } catch (error) {
      const failed = await pool.query(
        `INSERT INTO assistant_turns(session_id,user_id,client_id,prompt,context,status,answer,sources,policy_version) VALUES($1,$2,$3,$4,$5,'failed',$6,'[]'::jsonb,$7) ON CONFLICT(user_id,client_id) DO NOTHING RETURNING id`,
        [
          session,
          uid,
          messageId,
          message.body,
          JSON.stringify({ conversationId }),
          error instanceof AgentError || error instanceof AccessError
            ? error.message
            : "I couldn’t start that request. Please try again.",
          ORB_POLICY_VERSION,
        ],
      );
      if (failed.rowCount)
        await sharedReply(await getTurn(failed.rows[0].id, uid));
    }
  }
  async function routes(instance: FastifyInstance) {
    app = instance;
    instance.addHook("preHandler", async (request, reply) => {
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
      reply.header("Cache-Control", "no-store");
    });
    instance.setErrorHandler((error, _request, reply) => {
      if (error instanceof AccessError)
        return reply.code(error.statusCode).send({ error: error.message });
      if (error instanceof ContentError)
        return reply.code(error.status).send({ error: error.message });
      if (error instanceof ZodError)
        return reply.code(400).send({ error: "Check the supplied fields." });
      if (error instanceof AgentError)
        return reply.code(error.status).send({ error: error.message });
      return reply
        .code(500)
        .send({ error: "Unable to complete the assistant request." });
    });
    instance.get("/api/assistant/config", async () => ({
      configured: !!process.env.OPENAI_API_KEY || !!injectedModel,
      model: injectedModel?.name ?? openAIModel().name,
      tools: platformTools(app, snapshot).map((t) => ({
        name: t.name,
        label: t.label,
        write: t.write,
      })),
    }));
    instance.get(
      "/api/assistant/sessions",
      async (request) =>
        (
          await pool.query(
            `SELECT id,title,conversation_id AS "conversationId",root_message_id AS "rootMessageId" FROM assistant_sessions WHERE user_id=$1 AND conversation_id IS NULL ORDER BY created_at DESC LIMIT 30`,
            [actors.get(request)!],
          )
        ).rows,
    );
    instance.post(
      "/api/assistant/sessions",
      async (request) =>
        (
          await pool.query(
            `INSERT INTO assistant_sessions(user_id) VALUES($1) RETURNING id,title,conversation_id AS "conversationId",root_message_id AS "rootMessageId"`,
            [actors.get(request)!],
          )
        ).rows[0],
    );
    instance.get<{ Params: { id: string } }>(
      "/api/assistant/sessions/:id",
      async (request) => {
        const uid = actors.get(request)!;
        await sessionAccess(request.params.id, uid);
        await pool.query(
          `UPDATE assistant_turns SET status='failed',answer='This request was interrupted. Please try again.',updated_at=now() WHERE session_id=$1 AND status='running' AND updated_at<now()-interval '3 minutes'`,
          [request.params.id],
        );
        const session = await sessionAccess(request.params.id, uid);
        const rows = (
          await pool.query(
            `SELECT ${turnFields} FROM assistant_turns t WHERE session_id=$1 ORDER BY created_at,id LIMIT 100`,
            [request.params.id],
          )
        ).rows;
        return Promise.all(
          rows.map((t) => presentTurn(t, session.conversationId)),
        );
      },
    );
    instance.post<{ Params: { id: string } }>(
      "/api/assistant/sessions/:id/messages",
      async (request) => {
        const input = z
          .object({
            prompt: z.string().trim().min(1).max(6000),
            promptContent: z.unknown().optional(),
            context: contextInput,
            clientId: id,
          })
          .strict()
          .parse(request.body);
        let content: ChatDocument | null = null;
        if (input.promptContent != null) {
          try {
            content = parseChatDocument(input.promptContent);
          } catch {
            throw new AgentError(400, "Invalid message formatting.");
          }
          if (JSON.stringify(content).length > 30000)
            throw new AgentError(400, "This formatted message is too large.");
        }
        const prompt = content
          ? chatDocumentText(content).trim()
          : input.prompt;
        if (!prompt || prompt.length > 6000)
          throw new AgentError(
            400,
            "Messages must contain between 1 and 6,000 characters.",
          );
        return startTurn(
          actors.get(request)!,
          request.headers.cookie ?? "",
          request.params.id,
          prompt,
          input.context,
          input.clientId,
          content,
        );
      },
    );
    instance.get<{ Params: { id: string } }>(
      "/api/assistant/turns/:id/audit",
      async (request) => {
        const uid = actors.get(request)!,
          turn = await getTurn(request.params.id, uid);
        if (turn.userId !== uid || turn.contextUnavailable)
          throw new AgentError(403, "This audit trail is not available.");
        return (
          await pool.query(
            `SELECT id,actor_user_id AS "actorUserId",executor,turn_id AS "turnId",action_id AS "actionId",event,details,created_at AS "createdAt" FROM assistant_audit_events WHERE turn_id=$1 ORDER BY created_at,id`,
            [turn.id],
          )
        ).rows;
      },
    );
    instance.get<{ Params: { id: string } }>(
      "/api/assistant/turns/:id",
      async (request) => getTurn(request.params.id, actors.get(request)!),
    );
    instance.post<{ Params: { id: string } }>(
      "/api/assistant/turns/:id/cancel",
      async (request) => {
        const uid = actors.get(request)!,
          turn = await getTurn(request.params.id, uid);
        if (turn.userId !== uid)
          throw new AgentError(403, "Only the requester can cancel this turn.");
        await pool.query(
          `UPDATE assistant_turns SET status='cancelled',answer='Cancelled. Pending changes were not applied.',actions=(SELECT coalesce(jsonb_agg(CASE WHEN a->>'status'='pending' THEN jsonb_set(a,'{status}','"rejected"') ELSE a END),'[]'::jsonb) FROM jsonb_array_elements(actions) a),updated_at=now() WHERE id=$1 AND status IN ('running','awaiting_approval') AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(actions) a WHERE a->>'status'='executing')`,
          [turn.id],
        );
        controllers.get(turn.id)?.abort();
        await sharedReply(await getTurn(turn.id, uid));
        return { ok: true };
      },
    );
    instance.post<{ Params: { id: string; actionId: string } }>(
      "/api/assistant/turns/:id/actions/:actionId",
      async (request) => {
        const uid = actors.get(request)!,
          turn = await getTurn(request.params.id, uid);
        if (turn.userId !== uid)
          throw new AgentError(
            403,
            "Only the requester can approve this change.",
          );
        if (turn.contextUnavailable)
          throw new AgentError(
            403,
            "Source access or policy changed. Start a fresh request.",
          );
        const { approve, edits } = z
            .object({
              approve: z.boolean(),
              edits: z.record(z.string(), z.unknown()).optional(),
            })
            .strict()
            .parse(request.body),
          actionId = id.parse(request.params.actionId);
        const c = await pool.connect();
        let action: AssistantAction;
        try {
          await c.query("BEGIN");
          const raw = (
            await c.query(
              "SELECT actions,status,context FROM assistant_turns WHERE id=$1 FOR UPDATE",
              [turn.id],
            )
          ).rows[0];
          action = raw.actions.find((a: AssistantAction) => a.id === actionId);
          if (!action) throw new AgentError(404, "Action not found.");
          if (action.status !== "pending") {
            await c.query("COMMIT");
            return getTurn(turn.id, uid);
          }
          if (raw.status !== "awaiting_approval")
            throw new AgentError(
              409,
              "This proposal is no longer awaiting approval.",
            );
          if (approve && edits) {
            const allowed = new Set([
              "title",
              "name",
              "description",
              "body",
              "text",
              "priority",
              "status",
              "points",
              "startsAt",
              "durationMinutes",
              "date",
              "completed",
              "goal",
              "durationDays",
              "startDate",
              "releaseDate",
            ]);
            if (Object.keys(edits).some((k) => !allowed.has(k)))
              throw new AgentError(
                400,
                "Only displayed content fields can be edited.",
              );
            const tool = platformTools(app, snapshot).find(
              (t) => t.name === action.tool && t.write,
            );
            if (!tool) throw new AgentError(400, "Action unavailable.");
            action.args = tool.schema.parse({
              ...action.args,
              ...edits,
            }) as Record<string, unknown>;
          }
          if (approve) {
            if (action.policyVersion !== ORB_POLICY_VERSION)
              throw new AgentError(
                409,
                "Orb policy changed. Request a new proposal.",
              );
            const session = await sessionAccess(turn.sessionId, uid);
            await validateTurnSources(turn.id, uid, session.conversationId);
            const teamId = session.conversationId
              ? (
                  await c.query(
                    "SELECT team_id FROM conversations WHERE id=$1",
                    [session.conversationId],
                  )
                ).rows[0]?.team_id
              : null;
            const policies = await authorizeTool(
              {
                uid,
                context: raw.context,
                shared: !!session.conversationId,
                conversationId: session.conversationId ?? undefined,
                teamId,
              },
              action.tool,
              action.args,
              true,
            );
            if (
              JSON.stringify(policies) !== JSON.stringify(action.policies ?? [])
            )
              throw new AgentError(
                409,
                "Team policy changed. Request a new proposal.",
              );
          }
          action.status = approve ? "executing" : "rejected";
          await c.query(
            "UPDATE assistant_turns SET actions=$2,updated_at=now() WHERE id=$1",
            [turn.id, JSON.stringify(raw.actions)],
          );
          await c.query("COMMIT");
        } catch (e) {
          await c.query("ROLLBACK");
          await audit(
            turn,
            "action.blocked",
            { reason: "current_access_or_policy" },
            actionId,
          );
          throw e;
        } finally {
          c.release();
        }
        await audit(
          turn,
          approve ? "action.approved" : "action.declined",
          { tool: action.tool, approvedBy: uid },
          actionId,
        );
        if (approve) {
          const session = await sessionAccess(turn.sessionId, uid);
          const context = (
            await pool.query(
              "SELECT context FROM assistant_turns WHERE id=$1",
              [turn.id],
            )
          ).rows[0].context;
          const teamId = session.conversationId
            ? (
                await pool.query(
                  "SELECT team_id FROM conversations WHERE id=$1",
                  [session.conversationId],
                )
              ).rows[0]?.team_id
            : null;
          let dispatched = false;
          try {
            const tool = platformTools(app, snapshot).find(
              (t) => t.name === action!.tool && t.write,
            );
            if (!tool) throw Error("This action is no longer available.");
            const executionScope: ToolScope = {
              uid,
              cookie: request.headers.cookie ?? "",
              conversationId: session.conversationId ?? undefined,
              teamId,
              shared: !!session.conversationId,
              context,
              actionId,
              trackSources: (refs) => track(turn.id, refs),
            };
            await validateTurnSources(turn.id, uid, session.conversationId);
            const currentSources = (
              await pool.query(
                "SELECT sources FROM assistant_turns WHERE id=$1",
                [turn.id],
              )
            ).rows[0].sources;
            await authorizeAudience(
              executionScope,
              action!.tool,
              action!.args,
              currentSources,
            );
            await tool.prepare(action!.args, executionScope);
            dispatched = true;
            action!.result = await orbExecution.run(
              { actorUserId: uid, turnId: turn.id, actionId },
              () => tool.invoke(action!.args, executionScope),
            );
            await audit(
              turn,
              "action.completed",
              { tool: action!.tool, approvedBy: uid },
              actionId,
            );
            action!.status = "completed";
          } catch (error) {
            await audit(
              turn,
              "action.failed",
              { tool: action!.tool },
              actionId,
            );
            action!.status =
              !dispatched || (error instanceof AgentError && error.status < 500)
                ? "failed"
                : "uncertain";
            action!.result = {
              error:
                error instanceof Error
                  ? error.message
                  : "The result is uncertain. Check the destination before retrying.",
            };
          }
        }
        const updated = await pool.connect();
        try {
          await updated.query("BEGIN");
          const raw = (
            await updated.query(
              "SELECT actions FROM assistant_turns WHERE id=$1 FOR UPDATE",
              [turn.id],
            )
          ).rows[0];
          const actions = (raw.actions as AssistantAction[]).map((a) =>
            a.id === actionId ? action! : a,
          );
          await updated.query(
            `UPDATE assistant_turns SET actions=$2,status=$3,updated_at=now() WHERE id=$1`,
            [
              turn.id,
              JSON.stringify(actions),
              actions.some((a) => ["pending", "executing"].includes(a.status))
                ? "awaiting_approval"
                : "completed",
            ],
          );
          await updated.query("COMMIT");
        } catch (e) {
          await updated.query("ROLLBACK");
          throw e;
        } finally {
          updated.release();
        }
        const result = await getTurn(turn.id, uid);
        await sharedReply(result);
        return result;
      },
    );
    instance.addHook("onClose", async () => {
      controllers.forEach((c) => c.abort());
      await Promise.allSettled([...jobs]);
    });
  }
  return { routes, mention, setPublisher };
}

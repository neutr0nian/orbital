import { pool } from "@teamspace/db";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AgentError, pageContext, type PageSnapshot } from "./context.js";
import {
  authorizeTool,
  sourceAccess,
  sourceRefs,
  teamPolicy,
  type SourceRef,
} from "./guardrails.js";
export type ToolScope = {
  uid: string;
  cookie: string;
  conversationId?: string;
  teamId?: string | null;
  shared?: boolean;
  context: {
    pageId?: string;
    conversationId?: string;
    selection?: string;
    timezone?: string;
  };
  actionId?: string;
  trackSources?: (refs: SourceRef[]) => Promise<void>;
};
export type PlatformTool = {
  name: string;
  label: string;
  category: string;
  write: boolean;
  schema: z.ZodType;
  definition: unknown;
  prepare: (
    args: Record<string, unknown>,
    scope: ToolScope,
  ) => Promise<{ label: string; value: string }[]>;
  invoke: (args: unknown, scope: ToolScope) => Promise<unknown>;
};
const id = z.string().uuid(),
  text = z.string().trim().min(1).max(200),
  body = z.string().max(10000),
  rev = z.number().int().positive();
const ticket = {
  title: text,
  description: body,
  type: z.enum(["task", "bug", "story"]),
  status: z.enum(["backlog", "planned", "in_progress", "review", "done"]),
  priority: z.enum(["low", "medium", "high", "urgent"]),
  points: z.number().int().min(0).max(100).nullable(),
  assigneeId: z.string().max(200).nullable(),
  sprintId: id.nullable(),
  fixVersionId: id.nullable(),
};
const sprint = {
  name: text,
  goal: body,
  startDate: z.iso.date(),
  durationDays: z.number().int().min(1).max(90),
  status: z.enum(["planned", "active", "completed"]),
};
const version = {
  name: text,
  description: body,
  releaseDate: z.iso.date().nullable(),
  status: z.enum(["unreleased", "released"]),
};
export function platformTools(
  app: FastifyInstance,
  snapshot: PageSnapshot,
): PlatformTool[] {
  const all: PlatformTool[] = [];
  function add<S extends z.ZodRawShape>(
    name: string,
    label: string,
    category: string,
    write: boolean,
    shape: S,
    fn: (args: z.infer<z.ZodObject<S>>, scope: ToolScope) => Promise<unknown>,
  ) {
    const schema = z.object(shape).strict();
    const json = z.toJSONSchema(schema);
    delete json.$schema;
    all.push({
      name,
      label,
      category,
      write,
      schema,
      definition: {
        type: "function",
        name,
        description: `${label}. ${write ? "Proposes a change for human approval; does not execute it." : "Reads data the user can access."}`,
        strict: true,
        parameters: json,
      },
      prepare: async (args, scope) => {
        await authorizeTool(scope, name, args, true);
        const refs = sourceRefs(name, args, null, scope);
        await sourceAccess(
          scope.uid,
          refs,
          scope.shared ? scope.conversationId : undefined,
        );
        await scope.trackSources?.(refs);
        const preview: { label: string; value: string }[] = [];
        if (
          category === "personal" ||
          ["create_team", "create_page", "invite_to_call"].includes(name)
        )
          personal(scope);
        if (typeof args.teamId === "string") {
          await team(scope, args.teamId);
          const teams = (await request(scope, "GET", "/api/sprints/teams")) as {
            id: string;
            name: string;
            role: string;
          }[];
          const target = teams.find((t) => t.id === args.teamId);
          if (!target) throw Error("Team not accessible.");
          if (
            [
              "update_team",
              "create_sprint",
              "update_sprint",
              "create_fix_version",
              "update_fix_version",
            ].includes(name) &&
            target.role !== "admin"
          )
            throw Error("Only Team admins can manage this resource.");
          preview.push({ label: "Team", value: target.name });
          const details = (await request(
            scope,
            "GET",
            `/api/sprints/teams/${args.teamId}`,
          )) as {
            members: { id: string; name: string }[];
            sprints: { id: string; name: string }[];
            versions: { id: string; name: string }[];
          };
          for (const [key, label, items] of [
            ["assigneeId", "Assignee", details.members],
            ["sprintId", "Sprint", details.sprints],
            ["fixVersionId", "Fix version", details.versions],
          ] as const) {
            if (typeof args[key] === "string") {
              const item = items.find((i) => i.id === args[key]);
              if (!item) throw Error(`${label} is not available in this Team.`);
              preview.push({ label, value: item.name });
            }
          }
        }
        if (typeof args.pageId === "string") {
          await page(scope, args.pageId);
          const meta = (await request(
            scope,
            "GET",
            `/api/pages/${args.pageId}`,
          )) as { title: string; role: string };
          if (meta.role === "viewer")
            throw Error("Editor access is required to change this Page.");
          preview.push({ label: "Page", value: meta.title });
        }
        if (typeof args.conversationId === "string") {
          chat(scope, args.conversationId);
          const chats = (await request(
            scope,
            "GET",
            "/api/chat/conversations",
          )) as { id: string; name: string }[];
          const target = chats.find((c) => c.id === args.conversationId);
          if (!target) throw Error("Conversation not accessible.");
          preview.push({ label: "Chat", value: target.name });
        }
        if (
          scope.shared &&
          name === "schedule_call" &&
          args.conversationId !== scope.conversationId
        )
          throw Error("Schedule shared calls in this conversation.");
        if (Array.isArray(args.userIds)) {
          const people = (
            await pool.query(
              'SELECT id,name FROM "user" WHERE id=ANY($1::text[]) AND id<>$2',
              [args.userIds, "orbital-assistant"],
            )
          ).rows;
          if (people.length !== new Set(args.userIds).size)
            throw Error("One or more invitees are unavailable.");
          preview.push({
            label: "Invitees",
            value: people.map((p) => p.name).join(", "),
          });
        }
        return preview;
      },
      invoke: async (input, scope) => {
        const args = schema.parse(input);
        await authorizeTool(scope, name, args, write);
        await sourceAccess(
          scope.uid,
          sourceRefs(name, args, null, scope),
          scope.shared ? scope.conversationId : undefined,
        );
        let result: unknown = await fn(args, scope);
        // Listings must not let a disabled or unrelated Team leak through discovery.
        if (
          Array.isArray(result) &&
          [
            "list_pages",
            "list_chats",
            "list_planning_teams",
            "list_calls",
          ].includes(name)
        ) {
          const visible = [];
          for (const row of result) {
            try {
              await sourceAccess(
                scope.uid,
                sourceRefs(name, args, [row], scope),
                scope.shared ? scope.conversationId : undefined,
              );
              visible.push(row);
            } catch {
              /* omit inaccessible resource */
            }
          }
          result = visible;
        }
        const refs = sourceRefs(name, args, result, scope);
        await sourceAccess(
          scope.uid,
          refs,
          scope.shared ? scope.conversationId : undefined,
        );
        await scope.trackSources?.(refs);
        return result;
      },
    });
  }
  async function request(
    scope: ToolScope,
    method: "GET" | "POST" | "PATCH",
    url: string,
    payload?: unknown,
  ) {
    const response = await app.inject({
      method,
      url,
      headers: {
        cookie: scope.cookie,
        origin: process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
      },
      ...(payload ? { payload } : {}),
    });
    let data: unknown;
    try {
      data = response.json();
    } catch {
      throw Error("Unable to read the platform response.");
    }
    if (response.statusCode >= 400)
      throw new AgentError(
        response.statusCode,
        (data as { error?: string }).error ?? "Action unavailable.",
      );
    return data;
  }
  function personal(s: ToolScope) {
    if (s.shared)
      throw Error(
        "Personal data is private. Continue this request in your private Orb chat.",
      );
  }
  async function team(s: ToolScope, teamId: string) {
    if (s.shared && s.teamId !== teamId)
      throw Error(
        "Shared replies can access only this conversation’s Team. Use private Orb chat for other Teams.",
      );
  }
  function chat(s: ToolScope, conversationId: string) {
    if (s.shared && s.conversationId !== conversationId)
      throw Error("Shared replies can read only this conversation.");
  }
  async function page(s: ToolScope, pageId: string) {
    if (s.shared) {
      if (!s.teamId) throw Error("Read this Page in private Orb chat.");
      const shared = await pool.query(
        "SELECT 1 FROM page_team_shares WHERE page_id=$1 AND team_id=$2",
        [pageId, s.teamId],
      );
      if (!shared.rowCount)
        throw Error(
          "Only Pages shared with this Team can be read in a shared thread.",
        );
    }
  }
  add(
    "get_current_context",
    "Read current context",
    "context",
    false,
    {},
    async (_, s) => {
      const result: Record<string, unknown> = {
        now: new Date().toISOString(),
        timezone: s.context.timezone ?? "UTC",
        shared: !!s.shared,
        selection: s.context.selection ?? null,
      };
      if (s.context.pageId) {
        await page(s, s.context.pageId);
        result.page = await pageContext(snapshot, s.context.pageId, s.uid);
      }
      if (s.context.conversationId) {
        chat(s, s.context.conversationId);
        result.conversationId = s.context.conversationId;
        result.messages = await request(
          s,
          "GET",
          `/api/chat/conversations/${s.context.conversationId}/messages?timeline=1`,
        );
      }
      if (s.teamId) {
        result.teamId = s.teamId;
        result.teamPolicy = await teamPolicy(s.teamId);
        result.requesterRole = (
          await pool.query(
            "SELECT role FROM team_members WHERE team_id=$1 AND user_id=$2",
            [s.teamId, s.uid],
          )
        ).rows[0]?.role;
      }
      return result;
    },
  );
  add(
    "discover_tools",
    "Find available platform tools",
    "context",
    false,
    {
      category: z.enum([
        "chat",
        "pages",
        "planning",
        "calls",
        "personal",
        "all",
      ]),
    },
    async (a) =>
      all
        .filter((t) => a.category === "all" || t.category === a.category)
        .map((t) => ({ name: t.name, label: t.label, write: t.write })),
  );
  add(
    "find_people",
    "Find people by name or email",
    "chat",
    false,
    { query: z.string().min(1).max(200) },
    (a, s) =>
      request(s, "GET", `/api/chat/users?q=${encodeURIComponent(a.query)}`),
  );
  add("list_chats", "List chats and Teams", "chat", false, {}, async (_, s) =>
    s.shared
      ? { conversationId: s.conversationId, teamId: s.teamId }
      : request(s, "GET", "/api/chat/conversations"),
  );
  add(
    "read_messages",
    "Read conversation messages including thread replies",
    "chat",
    false,
    { conversationId: id },
    (a, s) => {
      chat(s, a.conversationId);
      return request(
        s,
        "GET",
        `/api/chat/conversations/${a.conversationId}/messages?timeline=1`,
      );
    },
  );
  add(
    "find_messages",
    "Search messages within a conversation",
    "chat",
    false,
    { conversationId: id, query: z.string().min(2).max(200) },
    (a, s) => {
      chat(s, a.conversationId);
      return request(
        s,
        "GET",
        `/api/chat/conversations/${a.conversationId}/find?q=${encodeURIComponent(a.query)}`,
      );
    },
  );
  add(
    "send_message",
    "Send a message to a chat or thread",
    "chat",
    true,
    { conversationId: id, parentMessageId: id.nullable(), body: body.min(1) },
    (a, s) => {
      chat(s, a.conversationId);
      return request(
        s,
        "POST",
        `/api/chat/conversations/${a.conversationId}/messages`,
        {
          body: a.body,
          parentMessageId: a.parentMessageId,
          clientId: s.actionId ?? randomUUID(),
        },
      );
    },
  );
  add(
    "create_team",
    "Create a Team",
    "chat",
    true,
    { name: text, description: body },
    (a, s) => {
      personal(s);
      return request(s, "POST", "/api/chat/teams", a);
    },
  );
  add(
    "get_team",
    "Read Team details and members",
    "chat",
    false,
    { teamId: id },
    async (a, s) => {
      await team(s, a.teamId);
      return request(s, "GET", `/api/chat/teams/${a.teamId}`);
    },
  );
  add(
    "update_team",
    "Update Team name and description",
    "chat",
    true,
    { teamId: id, name: text, description: body },
    async ({ teamId, ...a }, s) => {
      await team(s, teamId);
      return request(s, "PATCH", `/api/chat/teams/${teamId}`, a);
    },
  );
  add(
    "list_pages",
    "Find accessible Pages",
    "pages",
    false,
    {},
    async (_, s) => {
      const pages = (await request(s, "GET", "/api/pages")) as {
        id: string;
        title: string;
      }[];
      if (!s.shared) return pages;
      if (!s.teamId) return [];
      const shared = (
        await pool.query(
          "SELECT page_id FROM page_team_shares WHERE team_id=$1",
          [s.teamId],
        )
      ).rows.map((r) => r.page_id);
      return pages.filter((p) => shared.includes(p.id));
    },
  );
  add(
    "read_page",
    "Read Page text, title, version and change hash",
    "pages",
    false,
    { pageId: id },
    async (a, s) => {
      await page(s, a.pageId);
      const meta = await request(s, "GET", `/api/pages/${a.pageId}`);
      return {
        ...(meta as object),
        ...(await pageContext(snapshot, a.pageId, s.uid)),
      };
    },
  );
  add(
    "create_page",
    "Create a private Page",
    "pages",
    true,
    { title: text },
    (a, s) => {
      personal(s);
      return request(s, "POST", "/api/pages", a);
    },
  );
  add(
    "rename_page",
    "Rename a Page",
    "pages",
    true,
    { pageId: id, title: text, version: rev },
    async ({ pageId, ...a }, s) => {
      await page(s, pageId);
      return request(s, "PATCH", `/api/pages/${pageId}`, a);
    },
  );
  add(
    "append_page_text",
    "Append drafted text to a Page without replacing existing content",
    "pages",
    true,
    { pageId: id, text: body.min(1), expectedHash: z.string().length(64) },
    async ({ pageId, ...a }, s) => {
      await page(s, pageId);
      return request(s, "POST", `/api/pages/${pageId}/append-text`, a);
    },
  );
  add(
    "list_planning_teams",
    "List Teams available for ticket and sprint planning",
    "planning",
    false,
    {},
    (_, s) =>
      s.shared
        ? Promise.resolve([{ id: s.teamId }])
        : request(s, "GET", "/api/sprints/teams"),
  );
  add(
    "read_planning_context",
    "Read Team sprints, fix versions and assignable members",
    "planning",
    false,
    { teamId: id },
    async (a, s) => {
      await team(s, a.teamId);
      return request(s, "GET", `/api/sprints/teams/${a.teamId}`);
    },
  );
  add(
    "list_tickets",
    "Find tickets by key or title within a Team",
    "planning",
    false,
    { teamId: id, query: z.string().max(200).nullable() },
    async (a, s) => {
      await team(s, a.teamId);
      return request(
        s,
        "GET",
        `/api/sprints/teams/${a.teamId}/tickets?q=${encodeURIComponent(a.query ?? "")}`,
      );
    },
  );
  add(
    "create_ticket",
    "Create a ticket in a Team, optionally in a sprint or fix version",
    "planning",
    true,
    { teamId: id, ...ticket },
    async ({ teamId, ...a }, s) => {
      await team(s, teamId);
      return request(s, "POST", `/api/sprints/teams/${teamId}/tickets`, a);
    },
  );
  add(
    "update_ticket",
    "Edit, assign, point or move a ticket using its current revision",
    "planning",
    true,
    { teamId: id, ticketId: id, revision: rev, ...ticket },
    async ({ teamId, ticketId, ...a }, s) => {
      await team(s, teamId);
      return request(
        s,
        "PATCH",
        `/api/sprints/teams/${teamId}/tickets/${ticketId}`,
        a,
      );
    },
  );
  for (const [kind, fields, label] of [
    ["sprints", sprint, "sprint"],
    ["versions", version, "fix version"],
  ] as const) {
    add(
      `create_${kind === "sprints" ? "sprint" : "fix_version"}`,
      `Create a ${label} (Team admins only)`,
      "planning",
      true,
      { teamId: id, ...fields },
      async ({ teamId, ...a }, s) => {
        await team(s, teamId);
        return request(s, "POST", `/api/sprints/teams/${teamId}/${kind}`, a);
      },
    );
    add(
      `update_${kind === "sprints" ? "sprint" : "fix_version"}`,
      `Update a ${label} (Team admins only)`,
      "planning",
      true,
      { teamId: id, id, revision: rev, ...fields },
      async ({ teamId, id, ...a }, s) => {
        await team(s, teamId);
        return request(
          s,
          "PATCH",
          `/api/sprints/teams/${teamId}/${kind}/${id}`,
          a,
        );
      },
    );
  }
  add(
    "list_calls",
    "Read accessible calls and scheduled meetings",
    "calls",
    false,
    {},
    async (_, s) => {
      const data = (await request(s, "GET", "/api/calls")) as {
        items: { conversationId: string | null }[];
      };
      return s.shared
        ? data.items.filter((c) => c.conversationId === s.conversationId)
        : data;
    },
  );
  add(
    "schedule_call",
    "Schedule a voice meeting and invite selected people",
    "calls",
    true,
    {
      title: text,
      conversationId: id.nullable(),
      userIds: z.array(z.string().min(1).max(200)).max(30),
      startsAt: z.iso.datetime({ offset: true }),
      durationMinutes: z.number().int().min(5).max(240),
    },
    (a, s) => {
      if (s.shared && a.conversationId !== s.conversationId)
        throw Error("Schedule shared calls in this conversation.");
      return request(s, "POST", "/api/calls", {
        ...a,
        clientId: s.actionId ?? randomUUID(),
      });
    },
  );
  add(
    "invite_to_call",
    "Invite people to an existing call",
    "calls",
    true,
    { callId: id, userIds: z.array(z.string().min(1).max(200)).min(1).max(29) },
    (a, s) => {
      personal(s);
      return request(s, "POST", `/api/calls/${a.callId}/invite`, {
        userIds: a.userIds,
      });
    },
  );
  add(
    "list_personal_items",
    "Read personal calendar events",
    "personal",
    false,
    {},
    async (_, s) => {
      personal(s);
      const result = (await request(s, "GET", "/api/widgets")) as {
        items: { kind: string }[];
      };
      return { items: result.items.filter((item) => item.kind === "event") };
    },
  );
  const personalFields = {
    title: text,
    body: z.string().max(20000),
    date: z.iso.date().nullable(),
    completed: z.boolean(),
  };
  add(
    "create_personal_item",
    "Create a personal all-day calendar event",
    "personal",
    true,
    { kind: z.enum(["event"]), ...personalFields },
    (a, s) => {
      personal(s);
      return request(s, "POST", "/api/widgets", a);
    },
  );
  add(
    "update_personal_item",
    "Update a personal calendar event",
    "personal",
    true,
    { id, revision: rev, ...personalFields },
    async ({ id, ...a }, s) => {
      personal(s);
      const row = (
        await pool.query(
          "SELECT 1 FROM personal_widget_items WHERE id=$1 AND user_id=$2 AND kind='event'",
          [id, s.uid],
        )
      ).rows[0];
      if (!row) throw Error("Calendar event not found.");
      return request(s, "PATCH", `/api/widgets/${id}`, a);
    },
  );
  return all;
}

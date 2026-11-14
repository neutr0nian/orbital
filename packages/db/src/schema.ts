export * from "./auth-schema.js";
import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { organization, session, user } from "./auth-schema.js";
export const ticketCompletions = pgTable("ticket_completions", {
  id: uuid().defaultRandom().primaryKey(),
  ticketId: uuid().notNull(),
  teamId: uuid().notNull(),
  assigneeId: text(),
  sprintId: uuid(),
  title: text().notNull(),
  number: integer().notNull(),
  points: integer(),
  completedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});
export const projects = pgTable("projects", {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: text()
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  name: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});
export const projectMembers = pgTable(
  "project_members",
  {
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text({ enum: ["manager", "contributor", "viewer"] })
      .notNull()
      .default("contributor"),
  },
  (t) => [uniqueIndex("project_member_unique").on(t.projectId, t.userId)],
);
export const documents = pgTable("documents", {
  id: uuid().defaultRandom().primaryKey(),
  projectId: uuid()
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text().notNull(),
  state: bytea(),
  updatedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});
export const tickets = pgTable("tickets", {
  id: uuid().defaultRandom().primaryKey(),
  projectId: uuid()
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text().notNull(),
  description: text().notNull().default(""),
  status: text({
    enum: ["backlog", "planned", "in_progress", "review", "done"],
  })
    .notNull()
    .default("backlog"),
  points: integer(),
  assigneeId: text().references(() => user.id, { onDelete: "set null" }),
});
export const teams = pgTable("teams", {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: text().references(() => organization.id, {
    onDelete: "cascade",
  }),
  name: text().notNull(),
  description: text().notNull().default(""),
  createdBy: text()
    .notNull()
    .references(() => user.id, { onDelete: "restrict" }),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});
export const teamMembers = pgTable(
  "team_members",
  {
    teamId: uuid()
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text({ enum: ["admin", "member"] })
      .notNull()
      .default("member"),
    joinedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.teamId, t.userId] }),
    index("team_members_user_idx").on(t.userId),
    check("team_member_role_check", sql`${t.role} in ('admin', 'member')`),
  ],
);
export const conversations = pgTable(
  "conversations",
  {
    id: uuid().defaultRandom().primaryKey(),
    organizationId: text().references(() => organization.id, {
      onDelete: "cascade",
    }),
    kind: text({ enum: ["room", "direct", "team"] }).notNull(),
    name: text(),
    isPrivate: integer().notNull().default(1),
    teamId: uuid()
      .unique()
      .references(() => teams.id, { onDelete: "cascade" }),
    directKey: text().unique(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    check(
      "conversation_shape_check",
      sql`(${t.kind} = 'team' and ${t.teamId} is not null and ${t.directKey} is null) or (${t.kind} = 'direct' and ${t.teamId} is null and ${t.directKey} is not null) or (${t.kind} = 'room' and ${t.teamId} is null and ${t.directKey} is null)`,
    ),
  ],
);
export const conversationMembers = pgTable(
  "conversation_members",
  {
    conversationId: uuid()
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [
    uniqueIndex("conversation_member_unique").on(t.conversationId, t.userId),
  ],
);
export const messages = pgTable(
  "messages",
  {
    assistantTurnId: uuid(),
    assistantActionId: uuid(),
    id: uuid().defaultRandom().primaryKey(),
    conversationId: uuid()
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    authorId: text()
      .notNull()
      .references(() => user.id),
    parentMessageId: uuid().references((): AnyPgColumn => messages.id, {
      onDelete: "cascade",
    }),
    content: jsonb(),
    clientId: uuid().notNull(),
    body: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("message_retry_unique").on(t.authorId, t.clientId),
    index("messages_thread_idx").on(
      t.conversationId,
      t.parentMessageId,
      t.createdAt,
      t.id,
    ),
    index("messages_history_idx").on(t.conversationId, t.createdAt, t.id),
  ],
);
export const mentions = pgTable(
  "mentions",
  {
    messageId: uuid()
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("mention_unique").on(t.messageId, t.userId)],
);

export const teamRelations = relations(teams, ({ many, one }) => ({
  members: many(teamMembers),
  creator: one(user, { fields: [teams.createdBy], references: [user.id] }),
  conversation: one(conversations),
}));
export const teamMemberRelations = relations(teamMembers, ({ one }) => ({
  team: one(teams, { fields: [teamMembers.teamId], references: [teams.id] }),
  user: one(user, { fields: [teamMembers.userId], references: [user.id] }),
}));
export const conversationRelations = relations(
  conversations,
  ({ one, many }) => ({
    team: one(teams, {
      fields: [conversations.teamId],
      references: [teams.id],
    }),
    participants: many(conversationMembers),
    messages: many(messages),
  }),
);
export const conversationMemberRelations = relations(
  conversationMembers,
  ({ one }) => ({
    conversation: one(conversations, {
      fields: [conversationMembers.conversationId],
      references: [conversations.id],
    }),
    user: one(user, {
      fields: [conversationMembers.userId],
      references: [user.id],
    }),
  }),
);
export const messageRelations = relations(messages, ({ one }) => ({
  conversation: one(conversations, {
    fields: [messages.conversationId],
    references: [conversations.id],
  }),
  author: one(user, { fields: [messages.authorId], references: [user.id] }),
}));

export const pages = pgTable(
  "pages",
  {
    id: uuid().defaultRandom().primaryKey(),
    ownerId: text()
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    title: text().notNull().default("Untitled"),
    state: bytea().notNull(),
    version: integer().notNull().default(1),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("pages_owner_idx").on(t.ownerId)],
);
export const pageUserShares = pgTable(
  "page_user_shares",
  {
    pageId: uuid()
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text({ enum: ["viewer", "editor"] }).notNull(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.pageId, t.userId] }),
    index("page_user_share_user_idx").on(t.userId),
    check("page_user_share_role", sql`${t.role} in ('viewer','editor')`),
  ],
);
export const pageTeamShares = pgTable(
  "page_team_shares",
  {
    pageId: uuid()
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    teamId: uuid()
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    role: text({ enum: ["viewer", "editor"] }).notNull(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.pageId, t.teamId] }),
    index("page_team_share_team_idx").on(t.teamId),
    check("page_team_share_role", sql`${t.role} in ('viewer','editor')`),
  ],
);
export const pageRelations = relations(pages, ({ one, many }) => ({
  owner: one(user, { fields: [pages.ownerId], references: [user.id] }),
  userShares: many(pageUserShares),
  teamShares: many(pageTeamShares),
}));
export const pageUserShareRelations = relations(pageUserShares, ({ one }) => ({
  page: one(pages, { fields: [pageUserShares.pageId], references: [pages.id] }),
  user: one(user, { fields: [pageUserShares.userId], references: [user.id] }),
}));
export const pageTeamShareRelations = relations(pageTeamShares, ({ one }) => ({
  page: one(pages, { fields: [pageTeamShares.pageId], references: [pages.id] }),
  team: one(teams, { fields: [pageTeamShares.teamId], references: [teams.id] }),
}));

// One event may have many recipients; read state belongs to each recipient.
export const notificationEvents = pgTable(
  "notification_events",
  {
    id: uuid().defaultRandom().primaryKey(),
    eventKey: text().notNull().unique(),
    kind: text().notNull(),
    actorId: text().references(() => user.id, { onDelete: "set null" }),
    resourceType: text().notNull(),
    resourceId: text().notNull(),
    conversationId: uuid().references(() => conversations.id, {
      onDelete: "cascade",
    }),
    messageId: uuid().references(() => messages.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("notification_events_order_idx").on(t.createdAt, t.id)],
);
export const notificationRecipients = pgTable(
  "notification_recipients",
  {
    eventId: uuid()
      .notNull()
      .references(() => notificationEvents.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    readAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.eventId, t.userId] }),
    index("notification_recipient_user_idx").on(t.userId, t.readAt, t.eventId),
  ],
);

export const sprints = pgTable(
  "sprints",
  {
    id: uuid().defaultRandom().primaryKey(),
    teamId: uuid()
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    name: text().notNull(),
    goal: text().notNull().default(""),
    startDate: text().notNull(),
    durationDays: integer().notNull().default(14),
    status: text().notNull().default("planned"),
    revision: integer().notNull().default(1),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("sprints_team_idx").on(t.teamId),
    check("sprint_duration_check", sql`${t.durationDays} BETWEEN 1 AND 90`),
    check(
      "sprint_status_check",
      sql`${t.status} in ('planned','active','completed')`,
    ),
    uniqueIndex("one_active_sprint_per_team")
      .on(t.teamId)
      .where(sql`${t.status}='active'`),
  ],
);
export const fixVersions = pgTable(
  "fix_versions",
  {
    id: uuid().defaultRandom().primaryKey(),
    teamId: uuid()
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    name: text().notNull(),
    description: text().notNull().default(""),
    releaseDate: text(),
    status: text().notNull().default("unreleased"),
    revision: integer().notNull().default(1),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("fix_version_team_name_unique").on(t.teamId, t.name),
    check(
      "fix_version_status_check",
      sql`${t.status} in ('unreleased','released')`,
    ),
  ],
);
// Legacy project tickets are retained; these tickets use the app's Team access model.
export const sprintTickets = pgTable(
  "sprint_tickets",
  {
    id: uuid().defaultRandom().primaryKey(),
    number: integer().generatedAlwaysAsIdentity().notNull().unique(),
    teamId: uuid()
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    title: text().notNull(),
    description: text().notNull().default(""),
    descriptionContent: jsonb(),
    type: text().notNull().default("task"),
    status: text().notNull().default("backlog"),
    priority: text().notNull().default("medium"),
    points: integer(),
    assigneeId: text().references(() => user.id, { onDelete: "set null" }),
    sprintId: uuid().references(() => sprints.id, { onDelete: "set null" }),
    fixVersionId: uuid().references(() => fixVersions.id, {
      onDelete: "set null",
    }),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    revision: integer().notNull().default(1),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("sprint_tickets_team_number_idx").on(t.teamId, t.number),
    index("sprint_tickets_sprint_idx").on(t.sprintId),
    index("sprint_tickets_version_idx").on(t.fixVersionId),
    check(
      "ticket_status_check",
      sql`${t.status} in ('backlog','planned','in_progress','review','done')`,
    ),
    check(
      "ticket_priority_check",
      sql`${t.priority} in ('low','medium','high','urgent')`,
    ),
    check("ticket_type_check", sql`${t.type} in ('task','bug','story')`),
    check("ticket_points_check", sql`${t.points} BETWEEN 0 AND 100`),
  ],
);

export const pageImages = pgTable(
  "page_images",
  {
    id: uuid().defaultRandom().primaryKey(),
    pageId: uuid()
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    uploadedBy: text().references(() => user.id, { onDelete: "set null" }),
    mediaType: text().notNull(),
    bytes: bytea().notNull(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("page_images_page_idx").on(t.pageId)],
);

export const messageStars = pgTable(
  "message_stars",
  {
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    messageId: uuid()
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.messageId] })],
);
export const userPresence = pgTable("user_presence", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  lastSeenAt: timestamp({ withTimezone: true }).notNull(),
});
export const presenceConnections = pgTable(
  "presence_connections",
  {
    id: uuid().primaryKey(),
    sessionId: text()
      .notNull()
      .references(() => session.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    state: text().notNull(),
    heartbeatAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("presence_user_idx").on(t.userId, t.heartbeatAt),
    check("presence_state_check", sql`${t.state} IN ('online','away')`),
  ],
);

export const conversationFavorites = pgTable(
  "conversation_favorites",
  {
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    conversationId: uuid()
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.conversationId] })],
);

export const messagePins = pgTable("message_pins", {
  messageId: uuid()
    .primaryKey()
    .references(() => messages.id, { onDelete: "cascade" }),
  pinnedBy: text().references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});

export const personalWidgetItems = pgTable(
  "personal_widget_items",
  {
    id: uuid().defaultRandom().primaryKey(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text().notNull(),
    title: text().notNull(),
    body: text().notNull().default(""),
    date: text(),
    completed: integer().notNull().default(0),
    revision: integer().notNull().default(1),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("personal_widget_owner_idx").on(t.userId, t.kind),
    check("widget_kind_check", sql`${t.kind} in ('todo','note','event')`),
    check("widget_completed_check", sql`${t.completed} in (0,1)`),
  ],
);

export const calls = pgTable(
  "calls",
  {
    id: uuid().defaultRandom().primaryKey(),
    title: text().notNull(),
    createdBy: text()
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    conversationId: uuid().references(() => conversations.id, {
      onDelete: "set null",
    }),
    status: text().notNull().default("ringing"),
    startsAt: timestamp({ withTimezone: true }),
    durationMinutes: integer().notNull().default(30),
    endedAt: timestamp({ withTimezone: true }),
    revision: integer().notNull().default(1),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    check(
      "call_status_check",
      sql`${t.status} in ('scheduled','ringing','active','ended','cancelled')`,
    ),
    index("calls_schedule_idx").on(t.status, t.startsAt),
  ],
);
export const callParticipants = pgTable(
  "call_participants",
  {
    callId: uuid()
      .notNull()
      .references(() => calls.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    state: text().notNull().default("invited"),
    source: text().notNull().default("invited"),
    invitedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    joinedAt: timestamp({ withTimezone: true }),
    leftAt: timestamp({ withTimezone: true }),
    leaseAt: timestamp({ withTimezone: true }),
    connectionId: uuid(),
    sessionId: text().references(() => session.id, { onDelete: "set null" }),
  },
  (t) => [
    primaryKey({ columns: [t.callId, t.userId] }),
    index("call_participant_user_idx").on(t.userId),
    uniqueIndex("one_connected_call_per_user")
      .on(t.userId)
      .where(sql`${t.state} in ('connecting','joined')`),
    check(
      "call_participant_state_check",
      sql`${t.state} in ('invited','connecting','joined','left','declined','missed')`,
    ),
  ],
);

export const agentRuns = pgTable(
  "agent_runs",
  {
    id: uuid().defaultRandom().primaryKey(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    requestId: uuid().notNull(),
    pageId: uuid()
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    teamId: uuid()
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    sprintId: uuid()
      .notNull()
      .references(() => sprints.id, { onDelete: "cascade" }),
    pageTitle: text().notNull(),
    teamName: text().notNull(),
    sprintName: text().notNull(),
    sourceHash: text().notNull(),
    provider: text().notNull(),
    model: text().notNull(),
    prompt: text().notNull(),
    status: text().notNull().default("running"),
    draft: jsonb().notNull().default([]),
    result: jsonb().notNull().default([]),
    events: jsonb().notNull().default([]),
    usage: jsonb()
      .notNull()
      .default({ inputTokens: 0, outputTokens: 0, requests: 0 }),
    error: text(),
    revision: integer().notNull().default(1),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("agent_request_idempotency_idx").on(t.userId, t.requestId),
    index("agent_runs_owner_idx").on(t.userId, t.createdAt),
    check("agent_provider_check", sql`${t.provider} in ('demo','openai')`),
    check(
      "agent_status_check",
      sql`${t.status} in ('running','awaiting_approval','completed','cancelled','failed')`,
    ),
  ],
);

export const assistantSessions = pgTable(
  "assistant_sessions",
  {
    id: uuid().defaultRandom().primaryKey(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    conversationId: uuid().references(() => conversations.id, {
      onDelete: "cascade",
    }),
    rootMessageId: uuid().references(() => messages.id, {
      onDelete: "cascade",
    }),
    title: text().notNull().default("New chat"),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("assistant_sessions_owner_idx").on(t.userId),
    uniqueIndex("assistant_shared_thread_idx").on(
      t.conversationId,
      t.rootMessageId,
    ),
  ],
);
export const assistantTurns = pgTable(
  "assistant_turns",
  {
    id: uuid().defaultRandom().primaryKey(),
    sessionId: uuid()
      .notNull()
      .references(() => assistantSessions.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: uuid().notNull(),
    prompt: text().notNull(),
    promptContent: jsonb(),
    sources: jsonb(),
    policyVersion: text(),
    context: jsonb().notNull().default({}),
    status: text().notNull().default("running"),
    answer: text().notNull().default(""),
    actions: jsonb().notNull().default([]),
    activity: jsonb().notNull().default([]),
    usage: jsonb()
      .notNull()
      .default({ inputTokens: 0, outputTokens: 0, requests: 0 }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("assistant_turn_retry_idx").on(t.userId, t.clientId),
    index("assistant_turn_session_idx").on(t.sessionId, t.createdAt),
    check(
      "assistant_turn_status_check",
      sql`${t.status} in ('running','completed','awaiting_approval','cancelled','failed')`,
    ),
  ],
);

export const ticketComments = pgTable(
  "ticket_comments",
  {
    id: uuid().defaultRandom().primaryKey(),
    ticketId: uuid()
      .notNull()
      .references(() => sprintTickets.id, { onDelete: "cascade" }),
    authorId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: uuid().notNull(),
    body: text().notNull(),
    content: jsonb(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("ticket_comment_retry_idx").on(
      t.ticketId,
      t.authorId,
      t.clientId,
    ),
    index("ticket_comment_time_idx").on(t.ticketId, t.createdAt),
  ],
);
export const contentImages = pgTable(
  "content_images",
  {
    id: uuid().defaultRandom().primaryKey(),
    uploadedBy: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    conversationId: uuid().references(() => conversations.id, {
      onDelete: "cascade",
    }),
    ticketId: uuid().references(() => sprintTickets.id, {
      onDelete: "cascade",
    }),
    mime: text().notNull(),
    bytes: bytea().notNull(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("content_image_owner_idx").on(t.uploadedBy),
    check(
      "content_image_scope_check",
      sql`not (${t.conversationId} is not null and ${t.ticketId} is not null)`,
    ),
  ],
);

export const assistantTeamPolicies = pgTable("assistant_team_policies", {
  teamId: uuid()
    .primaryKey()
    .references(() => teams.id, { onDelete: "cascade" }),
  enabled: boolean().notNull().default(true),
  allowWrites: boolean().notNull().default(true),
  allowMessages: boolean().notNull().default(true),
  allowScheduling: boolean().notNull().default(true),
  revision: integer().notNull().default(1),
  updatedBy: text().references(() => user.id, { onDelete: "set null" }),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
export const assistantAuditEvents = pgTable(
  "assistant_audit_events",
  {
    id: uuid().defaultRandom().primaryKey(),
    actorUserId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    executor: text().notNull().default("orb"),
    turnId: uuid().references(() => assistantTurns.id, { onDelete: "cascade" }),
    actionId: uuid(),
    teamId: uuid().references(() => teams.id, { onDelete: "set null" }),
    event: text().notNull(),
    details: jsonb().notNull().default({}),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("assistant_audit_turn_idx").on(t.turnId, t.createdAt)],
);

// Access records exist only for invited guests. Existing users remain members.
export const guestAccess = pgTable("guest_access", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  disabled: boolean().default(false).notNull(),
  requiresPasswordChange: boolean().default(true).notNull(),
  demoTeamId: uuid().references(() => teams.id, { onDelete: "set null" }),
  usedCalls: integer().default(0).notNull(),
  orbChats: integer().default(2).notNull(),
  orbMessages: integer().default(20).notNull(),
  pages: integer().default(3).notNull(),
  usedOrbChats: integer().default(0).notNull(),
  usedOrbMessages: integer().default(0).notNull(),
  usedPages: integer().default(0).notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});
export const waitlistEntries = pgTable("waitlist_entries", {
  id: uuid().defaultRandom().primaryKey(),
  firstName: text().notNull(),
  lastName: text().notNull(),
  email: text().notNull().unique(),
  company: text(),
  reason: text(),
  status: text().default("pending").notNull(),
  userId: text().references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});
export const platformFeedback = pgTable("platform_feedback", {
  id: uuid().defaultRandom().primaryKey(),
  userId: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  category: text().default("general").notNull(),
  message: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});
export const accessAudit = pgTable("access_audit", {
  id: uuid().defaultRandom().primaryKey(),
  actorId: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  targetId: text(),
  action: text().notNull(),
  details: jsonb().notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});

export const orbOperatorControl = pgTable("orb_operator_control", {
  id: text().primaryKey(),
  enabled: boolean().notNull().default(true),
  dailyRequests: integer().notNull().default(100),
});
export const orbModelRequests = pgTable("orb_model_requests", {
  id: uuid().defaultRandom().primaryKey(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  inputTokens: integer(),
  outputTokens: integer(),
});

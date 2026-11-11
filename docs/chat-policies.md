# Chat, Teams, membership, and access policies

The platform is company-wide. Any authenticated registered user can start a private direct conversation with another registered user by exact email. No organization/workspace membership is required for this feature. Email is the user’s username. Authenticated users can search email prefixes through the bounded suggestion endpoint; unauthenticated requests cannot search.

## Access matrix

| Operation                         | Direct participant    | Team member   | Team admin                    | Unauthenticated / non-member |
| --------------------------------- | --------------------- | ------------- | ----------------------------- | ---------------------------- |
| Read or send messages             | Yes, own conversation | Yes, own Team | Yes, own Team                 | Denied                       |
| Read Team/member details          | No implicit access    | Yes           | Yes                           | Denied                       |
| Edit Team name/description        | —                     | No            | Yes                           | Denied                       |
| Add/remove other members          | —                     | No            | Yes                           | Denied                       |
| Promote/demote admins             | —                     | No            | Yes                           | Denied                       |
| Leave Team                        | —                     | Yes           | Only if another admin remains | Denied                       |
| Delete Team and messages          | —                     | No            | Yes, with UI confirmation     | Denied                       |
| Add participants to a direct chat | No                    | —             | —                             | Denied                       |

The creator becomes the first admin. All admins have equal authority. `createdBy` records provenance and does not grant permanent privileges after demotion or departure. Membership roles are independent of workspace roles and job titles. Membership updates never remove or demote the final admin; concurrent changes serialize on the Team row. A removed member loses all Team/history access. New members can read the Team's existing history.

## Relations and constraints

- `user` → many `team_members` → `teams`: composite primary key prevents duplicate memberships; role constrained to admin/member; membership records contain join timestamps.
- `teams` → one `conversations`: unique Team FK; deleting a Team cascades its conversation, messages, and mention records. Creator FK prevents deleting the creator account while a Team still references it; account deletion UI is not implemented.
- `user` → `conversation_members` → `conversations`: used only for direct chats. A canonical sorted participant key is unique, making simultaneous/reversed requests return the same conversation. Direct membership cannot be edited through these APIs.
- `conversations` → many `messages`: sender identity comes from the session, never request input. A user/client-message-ID unique index makes retries idempotent; different payloads using the same retry ID are rejected.
- Message history index: conversation, timestamp, ID. Pages return 50 messages, newest page first; older-page cursors retain PostgreSQL timestamp precision.
- Optional organization fields are reserved for other features, not used to authorize company-wide chat. Legacy room rows have no access through the new chat endpoints.

## API

All routes require a valid session. Mutation origins must match WEB_ORIGIN. Invalid input is rejected; inaccessible IDs return 404. Members attempting admin actions receive 403. Last-admin and duplicate-member conflicts return 409.

| Method           | Route under `/api/chat`                       | Purpose                                                  |
| ---------------- | --------------------------------------------- | -------------------------------------------------------- |
| GET              | /conversations                                | List accessible direct and Team conversations            |
| POST             | /direct                                       | Find/create a direct chat using `{ email }`              |
| POST             | /teams                                        | Create Team with `{ name, description }`                 |
| GET/PATCH/DELETE | /teams/:id                                    | Read/edit/delete Team                                    |
| POST             | /teams/:id/members                            | Add registered member using `{ email }`                  |
| PATCH            | /teams/:id/members/:userId                    | Set `{ role: admin or member }`                          |
| DELETE           | /teams/:id/members/:userId                    | Remove member or leave as self                           |
| GET              | /conversations/:id/messages?before=:messageId | Authorized history                                       |
| POST             | /conversations/:id/messages                   | Send `{ body, clientId }`                                |
| WebSocket        | /events                                       | Authenticated, origin-checked invalidation notifications |

Team metadata updates require the full name and description. Messages are plain text, trimmed, and limited to 10,000 characters. Team names are 1–80 characters; descriptions up to 500. Rendered text is escaped by React.

## Realtime behavior

The API emits content-free invalidations to affected users after commit. Session validity is rechecked before each notification; revoked sessions close. Removed members receive an invalidation to refresh away the old conversation, not message content. Clients refetch through the same permission-checked HTTP routes. The UI reconnects with backoff and polls every five seconds as fallback, including after reconnect.

Live delivery currently runs within one API process. Multiple processes rely on polling until a shared event bus is added. A client with previously viewed history may retain it in memory until its next invalidation/refetch; removal prevents future server reads and sends. No unread counts, read receipts, attachments, message editing/deletion, user mentions, or invitation emails are implemented.

## Verification

Run `npm run test:integration` against the dedicated test database, plus typecheck/build. Integration fixtures are removed after tests. The policy tests use multiple independently authenticated users and raw HTTP calls rather than relying on UI restrictions.

## Conversation UX

Conversations appear in two collapsible groups in the application sidebar: Teams and Chats. A person icon identifies direct chats; a group icon identifies Teams. Each group sorts by the latest message timestamp, falling back to creation time for empty conversations, with an ID tie-breaker. Selecting a conversation writes its ID to `/chat?conversation=...`, so refreshing and browser navigation preserve the selection.

The + button beside Chats opens the individual-chat shadcn Dialog directly; the + beside Teams opens the Create Team Dialog directly. Team members and settings use a right-side shadcn Sheet; adding a member opens a nested shadcn Dialog. The main canvas is reserved for the active conversation, with a scrollable message history and a composer anchored at the bottom. No second conversation list appears inside the canvas.

## Chat identity and composition

Usernames are the existing unique email addresses; no separate username column is needed. The shadcn combobox debounces email-prefix searches by 200 ms, cancels stale requests, supports keyboard selection, and shows name/email with circular shadcn avatars. The same control is used for adding Team members, excluding existing members.

The composer is a compact single-line shadcn Input with an accessible name and no visible Message label or separator above it. Enter sends; Shift+Enter does not submit. IME composition is not intercepted. Blank and pending sends are blocked, and retry IDs remain stable. The input stays focused while a send is pending. Multiline and rich text are deferred.

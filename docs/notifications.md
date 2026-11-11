# Notifications infrastructure

The notification bell, inbox panel and Home inbox card have been retired in favor of the Orb pane. This document describes the retained event/read infrastructure used by chat unread counters, call reminders and missed-call history.

The first producer is `message.created`. The infrastructure uses the existing PostgreSQL/Drizzle, Fastify, Better Auth, WebSocket, TanStack Query and shadcn stack. No external delivery service, queue or Redis is required.

## Data model and write path

`notification_events` stores a unique event key, kind, actor, resource type/id, optional message/conversation references and creation time. `notification_recipients` stores `(event_id, user_id)` and nullable `read_at`. Event content is shared; read state is personal. Indexed recipient lookups support the inbox and unread count.

The message transaction writes the message, event and recipient rows together. `createNotification(client, event)` takes the caller’s transaction client. Retries of the same message do not create another event; the event key and recipient primary key also prevent duplicates. Recipients are current conversation members, excluding the sender. Team row locking serializes sends with membership changes. Existing messages are not backfilled.

After commit, connected recipients receive only `notifications:changed`, never message content. Clients fetch authorized inbox data, reconnect with backoff, refresh on focus and poll every 15 seconds. This MVP’s live connection registry is local to one API process. A missed signal does not lose a stored notification.

## API and access

- `GET /api/notifications?before=<event UUID>`: newest-first keyset pagination, 30 items, unread count and next cursor. The cursor resolves its exact PostgreSQL timestamp so sub-millisecond precision is preserved.
- `POST /api/notifications/:id/read`: idempotently mark an accessible notification read for the signed-in recipient.
- `POST /api/notifications/read-all` with `{through: <newest displayed event UUID>}`: mark accessible notifications through that watermark read. Later events remain unread.
- `GET /api/notifications/events`: authenticated, same-origin WebSocket.

Every API authenticates the user. Writes require the app origin. Reads and writes recheck current conversation membership; removed Team members cannot retrieve previews or contribute hidden notifications to their unread count. Unsupported event kinds fail closed. Message and conversation deletion cascade notification deletion. Sign-out closes the notification socket; delivery and periodic socket checks revalidate sessions.

Preview text is derived from the message, not copied into notification storage. HTML is never rendered. The API returns at most 160 preview characters. Responses are `no-store`.

## UX

A bell at the far right of the global top bar shows the unread count (99+ cap). It opens the reusable right-side Widgets panel. Notifications appear above the widget area when present, showing actor, Team context where relevant, preview, timestamp and unread indicator. Opening the panel does not mark messages read. Selecting a notification marks it read and opens its chat. The panel closes after selecting a notification to reveal the chat. “Mark all read” is explicit; older entries can be loaded. Failures provide retry and reconnecting text explains polling fallback. No sounds, desktop push, browser permissions or email delivery are enabled.

## Extending it

A new kind (for example `page.updated` or `release.ready`) adds a typed producer, determines recipients, writes through the same transaction helper, and adds its authorization/presentation rule and frontend destination. Never rely on generic resource IDs alone for authorization.

For higher scale, add batching/grouping and per-conversation preferences first. Multiple API processes can use PostgreSQL LISTEN/NOTIFY as a transient wake-up bus; stored inbox rows remain authoritative. If email/push or asynchronous fan-out becomes necessary, add a transactional outbox and retrying worker with unique delivery keys, attempt counts and retry timestamps. Retention policies and external-delivery preferences should be defined before enabling those channels. This version does not claim distributed live fan-out or external-delivery guarantees.

## Validation

The notification integration suite covers authenticated access, per-user isolation, sender exclusion, duplicate retries, pagination, watermark read-all, idempotent reads, origin checks, Team membership revocation, transactional rollback, live signals, logout socket revocation and cascading deletion. It uses only the dedicated `_test` database.

## Panel composition

`NotificationsProvider` owns a single inbox cache and WebSocket for both the bell and the notification list. The bell only controls the widget panel; data fetching is separate from layout.

`SidePanel` uses the existing shadcn Sheet modal with shared Sidebar header and scrollable content primitives. It floats above the canvas with rounded corners, an 8px viewport inset, and a transparent dismissal backdrop. Opening it preserves canvas width. Controlled state, width, side and optional visible title remain reusable; the accessible title is retained when visually hidden. Sheet manages focus, Escape and backdrop dismissal independently of left navigation. Notifications use rounded card surfaces with an accent hover state.

`WidgetPanel` accepts typed widget slots (`id`, `title`, `content`). No widget types or persistence are implemented yet. With no slots, it shows only an outlined Add widgets button; the picker explicitly reports that no types are available. Notifications remain first. Future widgets can be introduced without coupling them to the notification transport.

The space switcher accepts `chevronPosition="start" | "end"`; the current layout uses end placement with an 8px gap immediately after the text. The logo is removed from this control, and the sidebar profile name/email spacing is tightened. Pages uses the standard shadcn Table auto layout with bounded title text instead of assigning all remaining width to the first column.

# Chat

## Message threads

Messages stay left aligned without bubbles or message avatars. Times remain visible and omit seconds. Centered separators group local calendar days as Today, Yesterday, or a date. Whole message rows open threads and receive an accent hover; Reply actions also remain keyboard accessible. Selecting text or clicking links does not open a thread. A visible reply count reopens an existing thread.

Replies use `messages.parent_message_id`, referencing the original top-level message. The main history excludes replies; `GET /api/chat/conversations/:id/messages?thread=<messageId>` returns that thread with the same cursor pagination. POST accepts an optional `parentMessageId`. Both routes check current conversation membership and validate that the root belongs to the same conversation. Nested threads are rejected. Idempotent retries include the parent identity. Replies use existing notifications and real-time invalidation.

The thread opens in a shadcn Sheet with its own composer, loading/error states, and paginated replies. Closing it preserves the main conversation draft.

## Formatted messages

The shared ChatComposer uses Tiptap and the Pages slash-command extension for paragraphs, headings, lists, checklists, quotes, code blocks and dividers. Image commands remain in Pages only. Formatting can be toggled from the composer or applied with its selection toolbar. Enter sends, Shift+Enter inserts a line break, and Enter selects an active slash command instead of sending it. Escape dismisses the menu before the surrounding thread. Main chat and thread replies use the same composer.

Messages optionally persist allowlisted JSON in `messages.content`; existing plain-text bodies remain valid. The server normalizes formatting, limits text length/node count/depth, derives a plain-text body for notifications, and rejects unsupported nodes or unsafe link protocols. Rendering uses React elements without raw HTML injection. Retry identity includes normalized content.

Validation: shared formatting/safety tests, local-calendar date tests, all five API integration suites, workspace types and production build pass. Browser checks cover slash selection, Shift+Enter, send/clear/focus, selection bolding, reload persistence, row-click thread opening and menu Escape behavior.

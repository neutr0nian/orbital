# Conversation unread counters

Each Favorites, Teams or Chats sidebar item displays its pending message count when positive, capped visually at 99+. The badge uses the existing cherry-red notification token; its accessible text includes the full count. No badge is shown for zero.

The conversation list returns `unreadCount` in the same permission-filtered query. Counts are distinct message IDs backed by unread notification receipts for the current user. They include thread replies, exclude self-authored messages and non-message events, and cannot expose revoked or private conversations. Message-send retries do not inflate counts. Legacy messages with no notification receipt are not retroactively assumed unread.

The sidebar shares the existing notification read state. Visible messages are acknowledged only after the existing focused/visible dwell rule. Opening a notification and Mark all read also acknowledge the corresponding pending receipts. Notification socket signals and successful read mutations invalidate the conversation list immediately, including read changes from another session; five-second polling remains a fallback. Merely loading the app or fetching a conversation does not clear counts.

Integration coverage verifies counts after a send/retry, zero for the sender, isolation from other users, clearing after acknowledgement, thread replies, Team messages and membership revocation. There is no second client-side counter or schema migration to drift out of sync.

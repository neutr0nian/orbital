# Global search

One persistent search trigger sits in the center of the workspace header, with “Search anything or ask Orb” and Cmd/Ctrl+K. Sidebar and browsing-page search inputs were removed. Entity pickers in creation, sharing and resource insertion dialogs retain their search fields because they select a value rather than browse the app.

Everywhere finds people, accessible Pages, Teams, chats, tickets and loaded accessible calls. Ticket search runs through `/api/sprints/search`, joins current Team membership, escapes wildcard input, caps results at 20 and validates query length. Ticket links preserve Team/key context and show a clearable filter on the destination table.

Inside a chat the same dialog offers This chat. Message queries run only after Enter (at least two characters), use the existing membership-scoped endpoint, and open the selected message/thread through existing notification navigation. Starred messages remain a separate read-only collection without a duplicate search field.

The existing skeleton/loading/error states and keyboard navigation are retained. Header layout keeps history and Orb at opposite ends, hides the development badge on small screens, and leaves room for the search trigger when the sidebar is collapsed.

Ask Orb opens a fresh chat in the right pane, capturing the current context and leaving the current route intact. The search frame has a fixed responsive height with scrollable results and reserved loading/status space.

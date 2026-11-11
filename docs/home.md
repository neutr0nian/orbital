# Home dashboard

Home is the signed-in default `/` route and first rail destination. The Home space includes both Overview and the existing Favorites, Teams and Chats groups. `/chat` deep links stay intact and activate Home in the rail. There is no separate Conversations rail item. Space buttons use a pointer cursor and existing tooltip/button states.

The Work space, old overview/health cards, feature-planning placeholder and landing-page Work demo were removed. `/planning` is retained only as a redirect to chats in Home for old bookmarks. Future AI conversations belong in Home chats; no agent implementation or live AI capability is implied by this change.

## Information priority

1. Four summaries distinguish personal open assignments from Team-wide in-progress/review tickets and active sprints. All accessible Teams contribute; a missing assignment in a private Team is never exposed.
2. Needs attention shows overdue active sprint/target release milestones and urgent tickets assigned to the user.
3. Active sprints show completion by ticket count and estimated points. My tickets lists the eight highest-priority open assignments with direct Team/key links.
4. Coming up shows live calls, scheduled meetings and personal all-day events for the next seven local days. It links to Calls or Calendar.
5. Notifications reuses the existing inbox and read actions, shows the latest five, and remains visible even when caught up. It is above the lower-priority deadline list.
6. Deadlines are active sprint end dates and unreleased fix-version target dates in the next 14 days. There is no fabricated ticket due date. Sprint end is inclusive (`start + duration - 1`), matching the Sprints UI. Separate overdue/upcoming query limits prevent overdue items from hiding future dates.

The page uses existing neutral theme tokens, Geist type scale, card borders, status pills, skeletons and responsive grids. No chart library or new dependency was added. Aggregate statistics are informational; individual rows and progress cards link to the appropriate Team/resource.

## Data and access

`GET /api/home?day=YYYY-MM-DD&timezone=IANA_ZONE` requires authentication. The client supplies its local day and timezone; the server validates both. One read-only repeatable-read transaction returns the dashboard snapshot. Every Team query joins current membership, personal events match the current owner, and calls reuse the voice-call access policy. The endpoint contains no mutation and requires no schema migration.

Home refreshes every 30 seconds and on focus. The notification card has been removed as part of replacing widgets and notifications UI with the contextual Orb pane. Coming up and Deadlines remain on Home.

Verification: Home integration coverage checks exact ticket totals, private-Team exclusion even with a foreign assignment, sprint completion/points, inclusive overdue date math, private calendar ownership, invited-call visibility, invalid dates/timezones, unauthenticated requests and membership revocation. Browser checks cover populated desktop/mobile rendering, keyboard-accessible links, a working ticket link, and pointer cursors. Legacy planning links lead to Home chats; the landing tour now has Conversations, Pages and Sprints.

Home omits the redundant current-date label and gives ticket row hover states horizontal padding. Conversation groups and items use the same shared sidebar typography as Sprints. Calendar uses the full available canvas width with bounded day-cell heights; right-panel calendar widgets retain their compact sizing.

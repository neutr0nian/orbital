# Product review — November 13, 2026

Scope: product navigation and authentication entry, shared chat/editor interactions, sidebar primitives, Pages selection, Sprint filters/cards, and completion-history persistence/reporting. Source checks cover all production modules; this pass does not constitute visual verification of every screen/device.

## Applied improvements

- Product entry uses real authentication; the legacy demo URL redirects to the workspace. Landing illustrations remain intact.
- Sidebar search reuses GlobalSearch, and conversation rows share one avatar component. Navigation groups use consistent spacing.
- Shared ChatHeader accepts presentation classes without duplicating headers. ChatComposer owns optional focus and list-aware placeholders.
- Tab accepts the current slash command. Sidebar keyboard handling ignores editable targets and already-handled events, preserving editor formatting.
- Pages bulk selection uses a stable toolbar position, checks ownership, confirms destructive operations, and retains failures for retry.
- Sprint filters use constrained widths; boards select a specific sprint by default. Cards reuse priority badges.
- Completion snapshots are recorded in the database for every write path. Reports enforce current Team membership and completion-time assignee credit, and omit deleted-ticket links.
- Work-history contracts live in shared types. Pure grouping logic is independently tested and groups by sprint identity rather than display name.

## Verification

- Workspace build and TypeScript checks pass.
- Workspace tests pass, including work-history grouping tests.
- Architecture checks pass for 207 production source files (dependency boundaries, explicit any, CSS important overrides).
- Database migration applied locally. Rollback-only verification confirms completion snapshots preserve points/title/assignee, no-op updates do not duplicate records, and reopening permits a new completion.
- Browser verified Orb autofocus, outside-click dismissal, and Down then Tab accepting a slash-menu heading. Empty heading/list blocks no longer retain the plain-text placeholder.
- Browser measured the Pages table top at 145px both before and after selection. Flex gaps replace sibling margins so an absolute selection toolbar cannot change table spacing.

## Remaining work

- Remaining browser verification: focus restoration and narrow-screen layouts across product screens.
- Orb threads, stars, engineering and repository product parity described in product-ui-parity.md.
- Completion history is a latest-completion report, not a full assignment-change audit. Old completed tickets have no invented completion date. Large histories should move to server-side aggregation and cursor pagination before broad scale.
- Vite still reports large application/LiveKit chunks; the production build succeeds.
- The completion capture trigger and its index are intentionally SQL-managed in migration 0026; preserve them during future schema changes.

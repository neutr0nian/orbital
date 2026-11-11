# Sprints and ticketing

Sprints replaces the former Releases space. Its sidebar contains Board, Tickets, Sprints and Fix versions. Existing `/releases` and `/board` links redirect to `/sprints/board`. The short vertical separator beside the sidebar toggle has been removed.

## Ownership and permissions

All resources belong to an existing Team. Current Team members can view planning data and create, update or delete tickets. Only Team admins can create, update or delete sprints and fix versions. Team removal immediately revokes API access. Writes require an authenticated session and the configured app Origin. Team locks serialize writes with membership changes. Linked sprints, versions and newly selected assignees must belong to the same Team. Former members may remain historical assignees; they gain no access and are labelled accordingly.

## Data

- `sprints`: Team, name, goal, start date, duration (1–90 calendar days), planned/active/completed state, revision and timestamps. Only one active sprint per Team. End date is inclusive: start + duration − 1 day.
- `fix_versions`: Team, unique name within Team, description, optional release date, unreleased/released state, revision and timestamps.
- `sprint_tickets`: Team, global `ORB-<number>` key, title, description, task/bug/story type, status, priority, nullable story points (0–100), assignee, sprint, fix version, creator, revision and timestamps.

These tables use the current Team model. The unused legacy project-based `tickets` table is preserved, without converting or deleting its records.

Deleting a sprint or version clears the relevant ticket links and increments affected ticket revisions. Deleting a Team cascades all its planning data. Ticket deletion is permanent and requires a UI confirmation. Every resource update/delete requires its current revision, returning 409 for stale edits.

## API

- `GET /api/sprints/teams`: only Teams the caller belongs to.
- `GET /api/sprints/teams/:teamId`: sprints, fix versions and current members.
- `GET /api/sprints/teams/:teamId/tickets`: filters `q` (title/key), `sprint` (UUID or `none`), `status`; `before` is an integer ticket-number cursor. Returns up to 100 tickets, next cursor and total. Newest ticket first.
- `POST /api/sprints/teams/:teamId/{tickets,sprints,versions}`.
- `PATCH /api/sprints/teams/:teamId/{tickets,sprints,versions}/:id`: editable fields plus `revision`.
- `DELETE /api/sprints/teams/:teamId/{tickets,sprints,versions}/:id?revision=N`.

Unknown fields, invalid dates, unsupported statuses, out-of-range values and cross-Team links are rejected. Resources belonging to another Team are not disclosed.

## UI

All creation/edit flows use shadcn dialogs. Team, status and association selectors use existing shadcn dropdowns. Tickets can move on the board by drag-and-drop or by the keyboard-accessible status dropdown on each card. Changes persist to the API; both Board and Tickets read the same data. Filters cover ticket title/key and sprint. Teams are preserved in URL navigation. Queries refresh every 10 seconds and on focus. Pagination has an explicit Load more button and count; the board does not silently imply that a partial list is complete.

Sprints and fix-version states are editable metadata. Completing a sprint does not automatically move unfinished tickets or close them. Reordering within columns, custom workflows, rich descriptions, ticket event notifications, burndown charts and automation are future additions.

## Validation

The dedicated `_test` database suite verifies ticket CRUD, persisted board state, admin/member/nonmember policies, cross-Team references, assignee validation, sprint dates/length, one-active-sprint constraint, version uniqueness, optimistic conflicts, origin checks, deletion link cleanup, pagination and membership revocation. Existing auth, chat, Pages and notification suites also run.

## Full ticket pages, comments and images

Ticket creation and editing now use `/sprints/teams/:teamId/tickets/:ticketId` (`new` for creation, `?edit=true` for editing). Board cards retain a read-only detail pane with explicit full-page and Edit actions. Team members can edit; saves retain optimistic revision checks. Navigation and browser unload warn about unsaved changes. A failed save keeps the draft.

Descriptions use the shared rich composer: formatting toolbar, selection menu, slash blocks and image upload/paste/drop. `description_content` stores normalized JSON alongside searchable plain text. Plain-text API edits intentionally clear old formatting. Ticket comments use the same composer and message layout, with 50-item cursor pagination, refresh and per-author client IDs for safe retries. Comments are scoped to current Team membership; no comment is posted by opening a ticket.

Migration 0020 adds description JSON, `ticket_comments` and `content_images`. The shared image endpoint accepts PNG/JPEG/WebP/GIF up to 5 MB, checks MIME signatures and authentication, and enforces per-user upload limits (40/hour, 100 MB total). A document can reference at most eight images. Private draft images bind to their destination when saved. Scoped images cannot be silently reused in another ticket or conversation. Image downloads recheck current membership and use private/no-store responses. Unreferenced draft uploads remain quota-bounded; automated garbage collection is not implemented yet.

The isolated content integration test covers rich persistence, comment retries, unauthorized reads/writes, cross-resource image sharing, access revocation and current image attachments reaching the assistant model adapter. Browser verification covers full-page editing, clean cancel, dirty-navigation protection, upload insertion and narrow layouts without changing demo ticket content.

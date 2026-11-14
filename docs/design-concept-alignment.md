# Product design alignment — November 14, 2026

Prepared on `design-concept-alignment`, based on `cbe6a48`. The frozen `design-review` branch and Cloudflare production settings are unchanged. This is a candidate update, not a deployment.

## Updated

- Search lives beside the sidebar collapse control, matching the product. A compact search control remains accessible when the sidebar is collapsed or on mobile, and Cmd/Ctrl+K still works.
- Team, direct-chat and favorite rows reuse the product's 16px ConversationSidebarAvatar rather than a separate avatar sizing rule.
- Removed extra indentation from Page favorites, Pages, Orb sessions and call rows. Group captions match the product's 13px muted typography.
- Account menu reuses KeyboardShortcutsDialog. Cmd/Ctrl+B toggles the sidebar outside editors and leaves editor bold handling intact. Already-handled and composition key events are ignored.
- Composer placeholders disappear for formatted empty blocks, matching the product's plain-paragraph-only rule.
- The board selects a specific sprint by default; All sprints remains available for Tickets and Backlog.
- Pages reserve selection-action space so selecting a checkbox does not insert a new row above the table.

## Deliberate differences

The prototype retains its fictional data, local state, repository/engineering simulations and no-backend entry. Product authentication, actual usage/billing information and database-dependent completion history are not copied into the public demo. Shared landing content and existing sidebar rail, badges, chat layout, slash commands, panel and editor primitives were already common.

## Validation

Prototype production build and TypeScript pass. All 27 web regression tests pass, including the no-backend/media-connection check, stored demo migration and scripted Orb scenarios. Architecture checks pass for 207 production modules. No browser automation surface was available during this scheduled run, so visual review at desktop/mobile widths remains required before publishing. Do not deploy this candidate over the judges' frozen site without explicit approval.

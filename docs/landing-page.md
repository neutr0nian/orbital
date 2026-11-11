# Orbital landing page

Public preview: `/welcome`. Signed-out workspace requests lead here; existing signed-in routes and workspace URLs remain intact. Log in / signup use the existing authentication pages.

The page uses the existing shadcn Button/Badge components, neutral theme tokens, Geist and typography utilities. The larger marketing headline and decorative orbit motif are scoped to `.orbital-landing`; the application design system is unchanged. No new dependencies, image services or animation packages were added.

## Interactive tour

- Conversations: open and close a sample message thread.
- Pages: edit a local brief and toggle sample sharing access.
- Sprints: move a sample ticket through To do, In progress and Done, then reset.

All demos use fictional content and component-local state. They never call message, sharing or ticket mutation APIs. Switching demos resets their local state. Roadmap capabilities are labeled separately from the existing features.

## Verification

- Workspace-wide TypeScript checks and production build passed.
- Browser checked the current demo controls: thread opening, brief editing/access and board movement.
- Light and dark themes checked; original dark preference restored.
- Mobile layouts checked at 390px and 320px with no horizontal page overflow; responsive overrides reset afterwards.
- Reduced-motion CSS disables animation/transitions throughout the landing page. Hero decoration is aria-hidden; skip link, headings, input label and pressed/expanded states are present.
- Signed-in Open workspace navigation still reaches the Home dashboard.

Visual references consulted for product storytelling and hierarchy: https://linear.app/ and https://www.notion.com/product. Orbital uses original copy, a space motif and its own three-space interactive tour, without importing reference assets or layouts.

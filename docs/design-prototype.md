# Orbital design prototype

The design prototype is a separate browser-only workspace at `/demo`. The landing structure, orbit animation and feature carousel remain intact. Landing authentication CTAs now open the demo. Normal app login/signup routes and backend providers remain unchanged.

## Run and publish

- Normal development: `npm run dev -w @teamspace/web`, then open `/demo`.
- Static build: `npm run build:prototype` from the repository root.
- Publish `apps/web/dist` to Cloudflare Pages. No API, database, environment secrets, LiveKit server or OpenAI account is required.
- Pages build command: `npm run build:prototype`; output: `apps/web/dist`; repository root as build root.
- `public/_redirects` supplies the SPA fallback for direct URLs. The static entry redirects `/` to `/welcome`, and legacy `/login` or `/signup` links to `/demo`.
- The regular `npm run build` still builds the existing application. Do not deploy that build as the standalone prototype.

## Isolation

`prototype-main.tsx` is selected by Vite only in prototype mode. It imports neither the authenticated app shell nor API/media providers. The demo also works at `/demo` in the ordinary application without mounting those providers.

All example users belong to a fictional company. Data is stored under `orbital-design-prototype-v1` in localStorage, separate from real sessions. Reset demo restores the examples. Different browsers do not share data. If storage is full or unavailable, the demo continues in memory and displays a warning. Images stay local and have a 1 MB per-image cap.

## Review journey

1. Home: review priorities, open an assigned ticket or the onboarding brief.
2. Home → Launch crew: read the discussion, reply in a thread, star a message, favorite a chat, create a Team or direct chat. Mention `@Orb` for a scripted shared-thread response.
3. Pages: create, edit rich text, use `/` blocks, paste/drop/upload images and change local sharing choices. Collaborator avatars are explicitly illustrative, not real multiplayer presence.
4. Orb: ask to plan the onboarding or create a ticket. Review and approve the proposal, then see the new ticket on the board. Ask to schedule a review to update the calendar.
5. Sprints: create a ticket in a dialog; open it in view mode and edit on the detail screen; add comments; drag tickets between columns; bulk-edit table rows; manage sprints and fix versions.
6. Settings → Repositories: connect through Source → Access → Review. Choose GitHub/GitLab, repository, branch, Team, read/propose permissions and context. This is a local simulation with no OAuth or real credentials.
7. Orb → Coding tasks: follow public tool activity, inspect a file tree and syntax-highlighted unified diff, switch to source, preview the result and inspect illustrative checks. Create a demo PR, then use Orb → Pull requests for summary, inline/general comments, per-file review, request changes, approval and a separate merge decision. Repository settings contain no PR workflow. Read-only/disconnected repositories cannot propose or merge changes. Orb chats show staged progress, sources, structured proposals, stop and follow-up controls.
8. Calls: schedule a meeting, join a simulated call, mute, invite Sam, preview screen sharing and leave. No microphone or screen is accessed, and no invitations are sent.
9. Search: find people, Pages, tickets and conversations or ask Orb in the right pane. `Cmd/Ctrl+K` opens search; `Cmd/Ctrl+J` opens Orb.
10. Settings: change the fictional profile/avatar and theme. Feedback is saved locally, not delivered to the product owner.

## Boundaries

Orb uses deterministic examples, not a live model. Repository connections/PRs and calls/screen sharing are simulations. Sharing is local metadata. There are no real authentication, email, push, collaboration or cross-device services. This is a UX evaluation environment, not the beta deployment.

Shared shadcn components, Geist/type tokens, profile avatars, Orb identity, floating panel and Pages slash commands are reused. Prototype models, state, editor transport and workflows live separately under `features/prototype`.

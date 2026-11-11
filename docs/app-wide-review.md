# App-wide engineering review

Reviewed 2026-11-11. This extends the earlier landing-only review to the frontend, API, database package, shared contracts, application shell, and collaboration scaffold.

## Result

The existing feature-oriented frontend and workspace package separation are suitable for this beta. The main problems were duplicated infrastructure, weak contracts between layers, mixed rendering/data responsibilities, and absent automated enforcement. Those problems were addressed in the changes below. An app-wide review does not establish that every interaction is bug-free or replace authenticated device testing.

## Fixes applied

| Finding | Change | Reason |
| --- | --- | --- |
| Nine feature clients repeated JSON fetch/error handling | `web/src/lib/http.ts`, with feature-local endpoint clients | Handles no-content responses, malformed proxy responses, false/zero bodies, cancellation, and HTTP status consistently. Binary uploads and page-unload keepalive requests deliberately retain their specialized transports. |
| Calling and assistant API helpers were exported from rendering/provider files | Dedicated `features/calls/api.ts` and `features/agent/api.ts` | Data consumers no longer import rendering modules just to make a request. |
| Client queries retried permission and validation failures | Shared `query-policy.ts` | HTTP 4xx errors require explicit user action; automatic retry remains bounded for network/server failures. Feature-specific retry settings still take precedence. |
| Chat and notification sockets repeated lifecycle/backoff code | `hooks/use-realtime-signal.ts` | One cleanup, retry, malformed-signal and connection-state implementation. Domain invalidation remains in each feature. |
| Notifications and tickets used nested scans to merge pagination | `lib/collections.ts` | Linear-time de-duplication preserves first-page values and server order. |
| Route registration contained the entire authenticated shell | `components/layout/app-shell.tsx` | Main owns bootstrapping and routes; the shell owns layout/providers/session presentation. |
| Sprints mixed workspace orchestration, board cards and planning forms | `sprint-board.tsx`, `planning-editor.tsx`, `view-config.ts`, `bulk-options.ts` | Board and cards are presentation components; the workspace retains queries and mutations. Removed unreachable ticket controls from the sprint/version dialog. |
| Sprints had another implementation of the shared select UI | Reused `OptionPicker`, with an optional merged class override | Search/select conventions and dropdown sizing have one implementation. |
| Status/type/priority values drifted between forms, types and API validators | Shared readonly enum definitions in `packages/shared/src/sprints.ts` | API validation and forms derive from the same values. Bulk field labels/defaults are configuration-based. |
| Access types were independently declared and admin member limits incorrectly appeared non-nullable | Shared discriminated `PlatformAccess` contract | Server serializes expiry timestamps and frontend narrows guest/member data. The contract does not grant authority; authorization stays on the server. |
| Four domains copied transaction handling | `packages/db/src/transaction.ts` | One connection/commit/rollback/release lifecycle. Rollback failure retains both errors and discards the broken connection. Domain locking and authorization remain inside callbacks. |
| Explicit `any` bypassed call notification/error types | Structural notification type and guarded error-code inspection | Production source no longer needs these type escapes. |
| Unused imports/locals and retired code remained | Removed unused bindings, retired Work editor and unused pin icon | Compiler now rejects unused locals and parameters across every workspace. |
| Complex view and access-label ternaries obscured rendering | Named helpers and keyed configuration | Decisions can be understood without reading nested JSX conditions. |
| Architecture/style rules existed only in prose | `npm run check:architecture` | Lightweight source checks reject explicit `any`, CSS `!important`, and forbidden browser/server/package imports. This is not a full React or accessibility linter. |

## Organization and ownership

```text
apps/web/src/
  main.tsx                 bootstrap, query client, route registration
  components/layout/       shell, rail, sidebar, global navigation and panels
  components/ui/           shadcn/Base UI primitives
  components/              reusable product visuals and loading states
  features/<domain>/       domain pages, controllers, hooks and endpoint clients
  hooks/                   browser/React behavior shared by domains
  lib/                     small independent transport, collection and policy helpers
apps/api/src/
  app.ts                   composition, transport hooks and service lifecycle
  <domain>.ts              domain routes and current domain services
  agent/                   model, harness, tool registry, guardrails and execution
packages/shared/src/       public contracts, domain enums and pure shared rules
packages/db/src/           schema, pool and transaction lifecycle
```

Keep feature-only types and helpers in their feature. Promote them only when they have multiple consumers or represent a public API contract. Do not turn `utils.ts` into a collection of unrelated business logic. Shared packages must not import app internals. Frontend code must not import server or database modules.

Use configuration for supported values, navigation, labels and repeated variations. Keep behavioral workflows explicit. Do not encode authorization or complex async control flow as generic configuration.

The API's current flat domain files are still understandable at this size. Large domains should next evolve into domain folders with routes, services, repository queries and schemas, preserving their public imports while moving one responsibility at a time. Moving files alone would not fix their coupling.

## Coverage by area

| Area | Reviewed concerns | Assessment / follow-up |
| --- | --- | --- |
| Auth, access, settings, feedback, admin | Session gating, guest/member types, form states, operator controls, privileged routes | Shared access contract corrected. Temporary credentials remain transient UI state. Integration tests cover isolation and revoked/expired access. |
| Home | Aggregation contract, independent loading/error states, data navigation, layout | Uses shared transport and domain DTO. Layout uses responsive grid/flex. Polling/freshness requirements should be measured with real usage. |
| Conversations | Providers, membership actions, pagination, visible-read acknowledgement, thread/date utilities, composer reuse | Socket lifecycle and pagination improved. Domain composition remains sizeable; message rendering and composer are already separate. More automated browser coverage is needed. |
| Pages | Sharing roles, editor lifecycle, collaboration/revocation, upload ownership, title editing | Shared UI and explicit error/loading paths are present. Page and chat image adapters deliberately retain different resource authorization scopes. Do not merge them without preserving those checks. |
| Sprints / tickets | Board overflow ownership, editor modes, bulk fields, revision conflicts, assignees, CRUD | Responsibilities split and selects/enums consolidated. Ticket comments and full-page editing remain in the ticket feature. Workspace table orchestration is still a larger module. |
| Orb | Dedicated/panel surfaces, context handoff, tool registry, on-behalf-of execution, scope policies, approval lifecycle | Existing shared chat primitives and server-owned checks are appropriate. Long assistant orchestration needs incremental decomposition and broader adversarial evaluations. No policy relaxed in this refactor. |
| Calls | Provider/media split, audio lifecycle, participant UI, screen sharing permission boundaries | JSON API is independent of provider rendering; LiveKit is still loaded on demand. Physical cross-network audio/screen-picker testing remains required. |
| Calendar / personal data | User-owned CRUD, revision handling, calendar adaptation | Calendar still legitimately uses personal-widget data/components despite removal of the old widget panel. Renaming/removing that domain requires preserving those consumers. |
| Notifications | Persistence, recipient isolation, read acknowledgement, event signals, pagination | Linear merge and shared connection cleanup applied. Notifications remain used by Home and message unread state even without the old notification panel. |
| Layout/design system | Geist/type tokens, shared primitives, sidebar hierarchy, panel sizing, scroll owners, important overrides | Existing design language retained. No production CSS important overrides. Static layout inspection is not equivalent to a device/zoom/accessibility matrix. |
| API and DB | Validation boundaries, resource membership, revisions, transactions, schema indexes, package dependencies | Transaction lifecycle consolidated. Integration coverage verifies domain policies. Many raw SQL query results still rely on driver defaults rather than named row types. |
| Collaboration process | Deployment ownership and authentication | `apps/collab` is a fail-closed scaffold, not the running Pages collaboration implementation, which is composed through the API. Do not deploy the scaffold as the production collaboration server. |

## Remaining findings, in priority order

1. **Authenticated UI regression coverage is incomplete.** The available browser was signed out, so this pass verified the public session boundary, not every signed-in screen at mobile/tablet/desktop, zoom, keyboard and assistive-technology settings. Database integration tests do not substitute for that work.
2. **Database result typing remains incomplete.** Explicit `any` is removed, but `pg` defaults can still yield implicitly untyped rows. Introduce named row contracts/domain mappers as queries change, starting with assistant execution and access administration. Generic request return types also do not provide runtime response validation.
3. **Large domain controllers remain.** Assistant orchestration, chat, administration and the ticket workspace need incremental extraction where independent state/lifecycle responsibilities justify it. Avoid mechanical component splitting that merely moves state coupling into props.
4. **Bundle warnings remain.** Main application and LiveKit chunks exceed Vite's warning threshold. Measure route payloads and evaluate additional boundaries. Raising the threshold is not a performance fix.
5. **CSS and dependency maintenance need dedicated passes.** Historical landing selectors and editor-specific overrides remain candidates for pruning. Browser/server package dependencies and updates should receive an explicit compatibility audit; no dependency versions changed here.
6. **No broad accessibility or performance certification.** Add automated keyboard/focus tests and browser instrumentation for long chats, large boards, collaborative editing and network reconnects. Real-device media validation and launch operational checks remain separately required.

## Validation

- All workspaces pass strict typechecking, including the new unused-local and unused-parameter rules.
- The architecture source check passes across production sources.
- Frontend runtime import graph scan found no import cycles at review time.
- Unit coverage includes HTTP error/cancellation/empty-response handling, query retry policy, pagination precedence, transaction rollback and connection disposal, plus the existing unit suite.
- The isolated integration suite covers 33 cases across authentication, guest isolation, chat, Pages collaboration, tickets, calls, notifications, Home and Orb policies/execution.
- Production build passes; bundle warnings remain visible.

Run `npm run typecheck`, `npm run check:architecture`, `npm test`, `npm run test:integration`, and `npm run build`. Integration tests require the isolated test database and local media services described in the existing operational docs.

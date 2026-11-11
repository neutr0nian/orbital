# Orb guardrails and access policy

Orb is a product-work assistant for planning, software, design, QA, documentation and collaboration. Its tone is calm, concise and practical. It can handle greetings, safe related questions and follow-ups; when intent or destination is unclear it asks a focused question. Unrelated requests receive a short redirect. It must not claim an action succeeded without a tool result.

## Enforcement layers

1. A bounded scope classifier runs before the main model in production. It allows relevant requests, asks for clarification, or declines unrelated/authority-bypass requests. Invalid or unavailable classification fails closed. This is probabilistic scope control, not a guarantee against every jailbreak.
2. Central instructions distinguish user intent from untrusted Page text, messages, selections and tool results. Selections are user/source data, never privileged system instructions. The model has typed tools, not arbitrary HTTP, SQL, shell or credentials.
3. Server checks apply to every tool call, independently of model instructions. Strict schemas reject unsupported arguments. Resource membership, role, sharing, Team policy and destination audience are checked.
4. Every mutation remains a persisted proposal requiring the requester's explicit approval. Approval cannot grant permissions the requester lacks. Access, source dependencies, policy revisions and resource freshness are checked again before execution.
5. Action claims deduplicate dispatch. Known preflight failures do not execute. Uncertain dispatched actions are not retried automatically.

The production model and scope adapter are server-owned. Injectable test adapters are application construction hooks, not client-selectable bypasses.

## On behalf of the user

The authenticated requester is the immutable actor. Existing authenticated application routes perform the action with that user's session; Orb cannot borrow an admin's authority. Trusted server execution context records the turn and action separately. Messages sent through approved actions retain the human author and show `via Orb`.

Audit events distinguish requester, executor (`user` or `orb`), turn, action, Team and policy version. Events record scope decisions, reads, proposals, approvals, denials and execution outcomes without duplicating prompts, source bodies or secrets. The requester can expand **View audit trail** in the chat. Other members do not gain access to a requester's private audit trail.

## Teams and multiple memberships

Membership in multiple Teams is not permission to mix all their information into a shared response. A shared `@Orb` thread is restricted to its originating conversation, its Team and Pages explicitly shared with that Team. Personal calendar data and other conversations are unavailable there. Direct-chat membership and Team membership are checked against their respective authoritative tables.

Private Orb chats can fetch sources the requester can currently access. Sources are tracked across the safe conversation history. Before publishing a mutation, every destination recipient must have access to all tracked sources. A private Page therefore cannot be copied into a Team ticket or message merely because its owner approves. Share the source through normal controls first, or start a new request using suitable sources. This conservative rule may reject writes after broad discovery across multiple Teams; it intentionally does not infer that private information was omitted from generated text.

Team admins can configure **Members & settings → Orb access**:

| Setting                 | Default | Effect                                             |
| ----------------------- | ------- | -------------------------------------------------- |
| Available in this Team  | Allowed | Allows Orb to use this Team's resources            |
| Propose changes         | Allowed | Allows proposals; human approval remains mandatory |
| Send approved messages  | Allowed | Allows the approved send-message tool              |
| Schedule approved calls | Allowed | Allows approved call scheduling/invitations        |

Members can inspect these controls; only current admins can save changes. Saves use revision checks. A changed policy invalidates pending proposals even if later settings appear equivalent. Role removal and new destination members are rechecked at execution.

## History and revocation

Each new turn stores its policy version and source references. History is revalidated before supplying it to the model or returning it through the API. Legacy turns without verifiable provenance, or turns whose sources are no longer accessible, are replaced in responses by an unavailable-context notice with no actionable proposals. Original database records are retained.

Assistant-linked shared message bodies are masked at read time, including notification previews and message search. The protected turn endpoint supplies the actual response after access checks. Completed assistant views refresh periodically (30 seconds); closing a cached view or losing access does not undo information already seen or previously transmitted to the provider. These checks are not a globally atomic revocation mechanism.

The older Page-to-ticket batch harness also checks source access, destination audience, Team policy and policy revision. Historical drafts created before this policy must be regenerated before approval.

## Scope and data limits

The existing bounded tool loop, timeouts, request limits and explicit approval requirements remain. Current-request images are permission-checked before forwarding. A small credential-pattern guard rejects common API-key/private-key shapes in prompts, proposals and output; it is not comprehensive DLP. There is no unrestricted file/network execution tool, deletion tool, permission-admin tool or unattended workflow executor.

This work does not create a separate knowledge-base index. Orb uses current context and permission-checked application tools. A future retrieval index must preserve resource IDs, ACL filters, provenance and revocation behaviour before its content enters a prompt.

## Storage and endpoints

Migrations 0021 and 0022 add source/policy provenance, Team policies, audit events and message action provenance. No historical message bodies are overwritten.

- `GET/PATCH /api/chat/teams/:id/orb-policy`: current-member read, current-admin write, optimistic revision.
- `GET /api/assistant/turns/:id/audit`: requester-only audit access after current turn access checks.
- Existing assistant turn/session/action endpoints preserve their authenticated access boundaries.

## Verification

`npm run typecheck`, `npm test`, `npm run test:integration` and `npm run build` pass. The integration suite has 29 tests, including 11 guardrail tests covering scope gating, untrusted selection, credential filtering, OBO provenance, exactly-once approval, Team policies, role/audience changes, legacy masking, source revocation and cross-Team isolation.

Live browser checks using OpenAI verified an allowed product-planning follow-up, an unrelated-request redirect, requester attribution in the audit trail and the Team policy settings UI. No normal Team policies or teammate messages were changed during those checks.

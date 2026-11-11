# Orbital assistant and harness

Orb is the conversational assistant in Orbital, with its own rail menu and chat-history sidebar (`/chat?assistant=true`). It can answer questions, ask for missing details, inspect permitted context and propose changes through a typed tool registry. It is not an autonomous background worker or a guarantee that every product action is available.

## Entry points

- Dedicated private chat with persisted sessions and recent history.
- Header Orb icon or Cmd/Ctrl+J opens the right-hand Orb chat pane and captures the current Page or chat.
- Global search → **Ask Orb** opens a new contextual chat in that pane and sends the typed request explicitly; typing does not call the model.
- Page **Ask Orb**, plus selected text → **Ask Orb** in the formatting menu.
- `@Orb` in any conversation posts the assistant's response and action proposals in a shared thread beneath that message. A mention inside an existing thread continues that thread. Other current members can inspect the result; only the requesting user can approve their proposal.

The assistant starts from the attached context and discovers more tools as needed. Model tools execute permission-checked reads immediately. Every mutation is a persisted proposal requiring explicit approval; displayed title/content can be edited before approval. Decline applies nothing. A follow-up can continue after approval; this version does not automatically execute a dependent multi-step workflow.

## Current tools

| Area          | Available capabilities                                                                                                                                      |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Conversations | Find people, list chats/Teams, read/search messages including replies, propose sending a message or creating/updating a Team                                |
| Pages         | Find/read accessible Pages, create a private Page, rename it, append drafted text without replacing existing content                                        |
| Sprints       | List planning Teams, read sprints/versions/members, find tickets, create/edit/assign/point/move tickets; create/update sprints and fix versions as an admin |
| Calls         | Read accessible calls, schedule a voice meeting, invite people to an existing call                                                                          |
| Calendar      | Read/create/update personal all-day calendar events                                                                                                         |

Deletion, permission administration, file uploads, repository/code execution and unattended scheduled AI workflows are not exposed. Existing focused Page-to-ticket batch drafts remain available under Orb → Ticket drafts, preserving prior run history and atomic batch approval.

## Architecture and trust boundaries

See [Orb guardrails and access policy](./orb-guardrails.md) for scope/tone rules, Team controls, on-behalf-of attribution, destination audience checks, history revocation and audit behaviour.

`platform-tools.ts` holds typed Zod schemas, categories, human labels and handlers. The model first receives context/discovery tools, then relevant category schemas. Actions reuse the authenticated platform routes and original user's session; the model never receives a credential or unrestricted HTTP/shell tool. Resource scope is checked before displaying proposals and again before execution. Existing platform policies, current membership and resource revisions remain authoritative.

`assistant-service.ts` runs a bounded Responses tool loop, stores public activity/usage and sessions/turns/actions in PostgreSQL (migration 0018), and publishes assistant messages through the existing chat/notification system. Shared replies use a non-login Orbital system identity. Requests are deduplicated by user/client request ID. Approval locks and claims each action before execution; repeated approvals cannot dispatch it again. An interrupted or uncertain action is never replayed automatically; users must inspect the destination. Cancellation rejects pending actions while preserving completed action records.

Private sessions belong to their creator. Shared threads only fetch their originating conversation, its Team resources and Pages explicitly shared with that Team. Personal calendars and other conversations stay unavailable there; continue privately for those requests. Revoked membership removes access. Page text/messages/tool output are untrusted reference data, not permission-granting instructions. Page append approval verifies a hash of the current title and Yjs state, persists a delta, and merges it into the live document. Existing text is preserved.

The current model adapter uses native server-side fetch to the OpenAI Responses API; no additional agent framework is required. Limits: 8 model round trips, up to 4 tool calls per response (provider parallel calls disabled), 4,000 output tokens per request, 60,000 aggregate reported tokens, 120-second turn deadline, one active turn per user and 20 starts/user/hour. Usage limits are checked after responses, not a guaranteed dollar cap. There are no automatic paid retries. History includes the previous 8 turns; Page text is capped at 16,000 characters and each tool result at 20,000 characters. Only permission-checked current-request images are forwarded; other attachments and historical images are not automatically sent. The single-process runner needs a durable queue, leases and broader evaluations before horizontal production scaling.

## OpenAI setup and subscription check

The adapter defaults to `gpt-5.4-mini` (configurable with `OPENAI_MODEL`), supports function calling through the Responses API, uses low reasoning effort, `store:false`, and replays encrypted reasoning context in-memory across tool calls. Provider storage settings do not by themselves imply Zero Data Retention; organization data controls still apply.

Set server environment variables in `.env`, then restart the API:

```dotenv
OPENAI_API_KEY=<your project API key>
OPENAI_MODEL=gpt-5.4-mini
# Optional: select the organization/project receiving your credits.
OPENAI_ORG_ID=
OPENAI_PROJECT_ID=
```

Never put credentials in frontend Vite variables, source code, screenshots or chat. OpenAI mode becomes available when a server key is configured; configuration presence is not proof that the key/model/credits work. The first real draft validates usable access. The adapter reports missing keys, invalid credentials, unavailable models, quota/rate limits and incomplete responses without silently switching to Demo.

On November 9, a user-supplied project API key was configured in the ignored, owner-readable server `.env` and the API restarted. A live `gpt-5.4-mini` smoke test completed three model requests, drafted three tickets, approved the batch and verified an idempotent approval retry in the dedicated test database. All synthetic fixtures were cleaned up. This verifies usable API access for that project/model. A subsequent signed-in billing check showed a $5.00 API credit balance on pay-as-you-go billing, with auto-reload off. That balance alone does not identify the ChatGPT subscription or whether credits originated from subscription benefits. Never copy the key into documentation or frontend code. Rotate credentials shared in chat.

Current official documentation says eligible paid Pro and Business subscriptions can claim API credits by linking an owned API organization. Eligibility includes subscription age, ownership and matching email requirements. Check the API credit benefit in ChatGPT billing or API Platform billing; ChatGPT sign-in alone is not an API credential. This implementation does not purchase credits or link accounts automatically.

Sources checked:

- https://developers.openai.com/api/docs/guides/chatgpt-api-credits
- https://developers.openai.com/api/docs/models/gpt-5.4-mini
- https://developers.openai.com/api/docs/guides/function-calling
- https://developers.openai.com/api/docs/guides/migrate-to-responses

## Verification

Dedicated `_test` database tests cover natural conversational replies, private history, dynamic discovery, no writes before approval, editable proposals, repeated approvals, cancellation, unsupported/deletion tool rejection, shared mention threading, requester-only approval, personal-data isolation, membership revocation and Page append access/freshness/content preservation. Existing auth/chat/notifications/sprints/widgets and focused agent tests remain in the integration suite.

Live browser verification confirmed a current-chat summary using OpenAI and an editable personal to-do proposal left unapproved. Responsive verification covers the assistant on a 390px viewport. A private labelled demo Page and earlier ticket drafts remain available for review. No assistant-generated actions were approved in the normal user database during these checks.

The isolated live smoke command `npx dotenv -e .env -- tsx scripts/agent-openai-smoke.ts` makes bounded real provider calls and verifies focused batch creation/idempotence, then removes its synthetic fixtures. It incurs normal API usage.

## Shared chat interface

Orb and teammate chats share `ChatHeader`, `ChatHistory`, `ChatDaySeparator`, `ChatMessageLayout`, and `ChatComposer`. The composer supports formatting, selection tools and slash commands; private Orb chats can insert permitted Page/ticket links without posting to another conversation. Formatted prompts are normalized with the same allowlisted parser as chat messages and persisted in `assistant_turns.prompt_content` (migration 0019). The model receives the bounded plain text and referenced links as untrusted source data; links do not grant access or enable arbitrary URL fetching.

The activity panel uses the existing shadcn Base UI Collapsible, showing actual public progress events while a request runs and a collapsed summary when it finishes. No hidden reasoning is displayed. The search dialog has a fixed responsive frame, scrollable results with reserved scrollbar space and a fixed status row, so fetching and scope changes do not move its frame. The global entry uses Orb's monochrome icon and invites both search and assistant requests. Old `@Orbital` mentions remain compatible while new mention suggestions use Orb and its icon.

## Contextual Orb pane and attachments

Orb replaces the former notification/widget panel. Page Ask Orb and search requests create new private contextual chats without navigating away. The header shortcut toggles the current pane; closing it preserves its unsent draft during the workspace session. Its modeless, overlay-free presentation permits working on the underlying page. New-chat generation guards prevent an older request from replacing a newer chat. Saved sessions remain accessible from the Orb space; the pane can expand to a full-page chat.

Widgets and notification list/bell UI have been removed, including the Home notification card. The Calendar space remains. Existing notification events/read receipts and call lifecycle infrastructure remain because chat unread counters, call reminders and missed-call records depend on them. Retired to-do/note tools are no longer advertised or executable through the assistant's personal-tool schemas; historical private data is retained.

The common composer now accepts uploaded, pasted and dropped images in chat, Orb, ticket descriptions and comments. Normalized local references persist with the rich content. Up to four current-request attachments are forwarded through Responses `input_image` after rechecking access. Previous conversation images and images mentioned by fetched resources are references only; the assistant must ask for attachment if it needs their pixels. Images shared through a Team thread stay within that chat's permissions. Upload limits and storage details are documented in `sprints.md`.

Official image input reference: https://developers.openai.com/api/docs/guides/images-vision?api-mode=responses

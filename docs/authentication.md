# User system

Email/password authentication is handled by Better Auth through the Drizzle PostgreSQL adapter. UI uses the official shadcn Card, Input, and Button components plus the shared type scale.

## Schema

| Table                          | Purpose                                                                     | Constraints                                                |
| ------------------------------ | --------------------------------------------------------------------------- | ---------------------------------------------------------- |
| user                           | Name, email, optional avatar, email-verification flag, timestamps           | Primary ID; unique email                                   |
| account                        | Credential provider and password hash; future OAuth credentials             | References user; cascades on user deletion                 |
| session                        | Session token, expiry, user, optional IP/user agent and active organization | Unique token; user foreign key; user index                 |
| verification                   | Expiring tokens for future verification/reset flows                         | Identifier index; not currently used by the UI             |
| organization/member/invitation | Existing workspace identity and role foundation                             | User/workspace foreign keys; workspace onboarding deferred |

Auth schema: `packages/db/src/auth-schema.ts`. Applied SQL lives in `packages/db/migrations`. These existing tables already support the requested flow; no duplicate user table or migration was needed. Profile name/email are returned by `/api/me` for authenticated users. Account hashes and session tokens are not returned by that endpoint.

## Behavior

- `/signup`: required name, email, password; automatic session creation on success.
- `/login`: email/password; existing sessions redirect to the workspace.
- Workspace routes: session loading state, retry on connectivity failure, redirect to login when signed out.
- Sidebar: current user's name/email and logout. Failed logout remains visible and retryable.
- Forms: native validation, pending state, safe server errors, correct autocomplete attributes. Password length is enforced server-side at 8–128 characters.
- Sessions use Better Auth cookies, not browser localStorage. `/api/me` independently rejects missing/revoked sessions.
- Rate-limit IP header is overwritten by the API from Fastify's observed address, preventing clients from spoofing it. Reverse proxy trust is not enabled.

## Scope

This implements identity and sessions. Resource-level RBAC, profile editing, workspace invitations, email verification, password recovery, and social sign-in are separate future work. New resource APIs must check both the authenticated session and resource membership.

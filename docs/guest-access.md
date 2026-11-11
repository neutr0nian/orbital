# Waitlist and guest access

Public self-service registration is closed. `/api/waitlist` stores one request per normalized email, returns the same success response for duplicates, and rate-limits submissions by socket IP. No account is created until approval.

## Administrator activation

Set server-only `ORBITAL_ADMIN_EMAILS` to a comma-separated allowlist of existing account emails and restart the API. Administrator activation is explicit through the server environment. Admin privileges are checked server-side on every admin request; Team admin membership grants no platform administrator privileges. Existing users remain full members and are not silently converted to guests.

The private admin panel reviews waitlist entries and feedback, accepts/rejects applications and changes guest allowances. Approval is a transaction with a row lock: duplicate approval cannot create duplicate users. The generated 192-bit temporary password is returned once in a no-store response; only its Better Auth password hash is stored. The administrator must deliver the credential through a trusted channel. No email provider is configured and the application sends no invitation email. A guest must replace the temporary password before accessing application data. Password changes verify the current password and revoke other sessions. The custom password endpoint allows five attempts per account and fifteen per socket IP per 15 minutes (process-local counters), before expensive password verification.

## Guest policy

Access starts on approval and ends at a configured timestamp (1–8,760 hours). Administrators can disable access or renew duration from the update time. Renewing does not reset consumed allowances. Team creation is excluded from guest access. Newly accepted guests receive a private prepared Team, shared example Page, sprint, fix version and tickets. They can create up to three calls of at most 30 minutes with participants in that environment. Guest discovery and invitations are restricted to the prepared Team. Guest destructive Page, Team and sprint operations are restricted. See `beta-operations.md` for invitation delivery, password resets, backup recovery and operator controls. Other platform actions continue to use normal membership and sharing policies.

Orb private conversations, Orb messages (including mentions in shared threads and legacy ticket-drafting requests), and Page creation have configurable limits. Allowances count accepted attempts, including actions that later fail, rather than refundable successful creations. Atomic conditional database updates prevent concurrent requests from exceeding the budget. Internal assistant tools use the same HTTP authorization/quota paths. Running Orb turns recheck guest access before reading tool data; action approvals recheck through their HTTP route.

Expired or disabled guests can still read their access summary, manage settings, change a password, sign out and submit feedback. All other API routes reject access. Page collaboration checks access on authentication and updates, plus a 15-second refresh; chat and notification sockets check on delivery and every 15 seconds. Access revocation therefore closes idle established collaboration/chat connections within 15 seconds; new REST requests are rejected immediately.

The append-only access audit records administrator approval, rejection and guest-policy changes with actor and target IDs. It never includes plaintext credentials. Feedback is stored privately for platform administrators. User profile settings support the established Orbital avatar set; account email changes are intentionally unavailable.

## Verification

`apps/api/src/access.integration.ts` uses only a dedicated database ending `_test` and exercises approval, duplicate approval, unauthorized administration, first-login password replacement, guest feature restrictions, concurrent quota requests, disabled/expired access and credential-free audit records. Existing integration fixtures may enable `allowTestSignup`, which only works against an `_test` database; production self-registration remains closed.

# Beta operations

## Admissions and recovery

Set the server-only `ORBITAL_ADMIN_EMAILS` to the existing host account email, restart the API, then open Administration through the account menu. Accept a waitlist entry and deliver the one-time temporary password privately with the login URL and expiry time. Record delivery in your cohort tracker. Never send credentials in feedback or chat logs. The tester must replace the password on first login.

Each new acceptance provisions a private Launch crew Team, a shared onboarding Page, an active sprint, a fix version and example board tickets. The accepting administrator hosts this environment. Testers can discover and invite only people in their assigned demonstration Team. Standard members retain the company-wide model. Do not add testers to real working Teams or share production documents with them. Existing guests need an administrator to prepare a Team before calls become available.

Administration → Users → Reset password generates a replacement password, revokes every existing session and reinstates the first-login password gate. Deliver it privately using the same invitation process. This path applies to invited guests. A disabled or expired guest still needs access renewed separately.

Guest Team creation and destructive Page, sprint and Team deletes are restricted. Guest calls have three creation attempts, including scheduled calls, with normal membership checks and a maximum 30-minute duration. Creation is transactional and retrying the same call identifier does not consume another slot. Their host can start additional calls. Orb and Page creation retain the configured per-user allowances. Seeded content does not consume the tester's creation allowance.

## Orb operator controls

Administration displays today's provider requests and reported token usage. Pause Orb stops subsequent model requests. Set server-only `ORB_ENABLED=false` for an environment-level pause. The global default is 100 provider requests per UTC day. PATCH `/api/admin/orb` with `{ "enabled": true, "dailyRequests": 100 }` updates the persistent allowance. Each request reserves a slot atomically before contacting the provider, including failed attempts. Output is capped at 2,000 tokens per request. These controls bound request count, not currency spend. Configure the provider's project budget before inviting external users. Pending operations may finish after a pause. New turns and approval requests are rejected while paused.

Rotate the credential previously shared in chat in the provider console, update only the server environment and restart. Validate with one small request. Account-console rotation requires the account owner.

## Backup and restore

Before a cohort, load the server environment and run `sh scripts/backup-db.sh /absolute/private/path/orbital.dump`. Store the dump outside the repository with restricted permissions. It contains private user data. Back up again before schema migrations or destructive administrative changes. Database dumps include stored image bytes and collaborative document state.

The repository also provides `dotenv -e .env -- tsx scripts/verify-backup.ts`, which creates a private dump, restores a newly named disposable database and compares all public table row counts and Page state size. If the app role cannot create databases, explicitly set `RESTORE_ADMIN_USER` to your local PostgreSQL maintenance role. It removes only the disposable database after verification.

Verify recovery into an empty disposable database ending `_restore_test` using `pg_restore --no-owner --no-privileges --dbname="$RESTORE_DATABASE_URL" /absolute/private/path/orbital.dump`. Confirm the users, Teams, Pages, tickets, image bytes and shares, then start a separate app against that restored database and open a representative Page and board. Record the timestamp and result. Restore production only after stopping application writers and arranging a maintenance window. A restore replaces state as of the backup, including passwords and access policies. Page revision history remains deferred.

## Physical-device call gate

Use two physical devices on different networks. Record browser, operating system, network and result for each step. Start and answer a voice call, verify both microphones and speakers, deny microphone permission and retry, disconnect and reconnect a network, share a real screen using the browser picker, cancel the picker, use browser Stop sharing, then leave the call. Confirm the other participant sees the resulting state and capture/audio tracks end. Also test a missed call and scheduled reminder. Synthetic tests support regression coverage but this gate requires human-operated devices.

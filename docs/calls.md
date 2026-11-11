# Voice calls

Orbital supports browser voice calls using LiveKit. The UI uses the existing Geist typography, neutral shadcn Base UI components, sidebar rail, right panels, dialogs and semantic destructive states. No LiveKit theme stylesheet is imported.

## User flows

- Calls in the rail opens All calls, Scheduled and Missed views. A call opens its details in the existing right panel.
- New call invites registered users; Schedule call uses the organizer's browser-local time and stores a UTC instant. Duration is informational (5–240 minutes), not an automatic hangup.
- Conversation headers offer start/schedule. Current conversation members are included; additional invitees can join the call without gaining chat or Team access. Participants originating from the conversation must retain membership. Explicit invitees have call-only access.
- Incoming calls have a looping local double-ring ringtone and Accept/Decline controls while Orbital is open. The ringtone stops on accept, decline, disconnect/end, or leaving the app. Silence ringtone mutes only the current invitation. Browsers may block autoplay; a genuine user interaction primes the local audio element, and an Enable call sounds control appears if playback is blocked. Browser/OS muted tabs or output volume still apply. Accept/Join requests microphone permission. The persistent call bar supports mute, microphone selection, speaking indicators, adding people, and leaving across route changes.
- Any participant can invite registered users. Only the organizer can end the call for everyone or cancel a schedule. Limits: 30 invitees including the organizer, one connecting/joined call per user across tabs.
- Notifications cover invitations, schedules, cancellations, missed calls and reminders. Opening details or joining/declining acknowledges that user's call notifications only.
- Reminder: once, 10 minutes before a schedule, including the organizer. Joining opens 10 minutes early. Notifications are in-app; no push, email, recording, transcription, or camera video is enabled. Incoming voice calls ring; other notifications do not play sounds.
- Unanswered immediate calls expire 60 seconds after the latest invitation; unjoined schedules expire 5 minutes after the scheduled start. Their invitees see missed calls. Active, answered calls can continue past the planned duration.
- Calendar and the Calendar widget display scheduled calls on their local day with a link to call details. They are not duplicated as personal all-day events.

## Local setup

Dependencies: `livekit-client`, `@livekit/components-react`, and `livekit-server-sdk`. The optional native client `@livekit/rtc-node` is a development dependency for the real-audio smoke test.

Install the media server from the official Homebrew formula on macOS: `brew install livekit`.
Configure `.env` with `LIVEKIT_URL=ws://127.0.0.1:7880`, `LIVEKIT_INTERNAL_URL=http://127.0.0.1:7880`, `LIVEKIT_API_KEY` and a randomly generated `LIVEKIT_API_SECRET` (at least 32 characters). Never use the example placeholders in deployment. The local environment was configured during implementation; credentials are stored only in ignored files.

Run `npm run db:migrate`, `npm run dev:voice`, and `npm run dev` in separate terminals. `dev:voice` generates the ignored `.local/livekit.yaml` from the environment and starts the official binary. Local media binds loopback only: signaling 7880, RTC TCP 7881 and UDP 50000–50100. This is for two browsers/clients on the same machine, not calls between separate devices.

For production, deploy LiveKit on a publicly reachable server or use LiveKit Cloud. Set HTTPS/WSS URLs and trusted TLS certificates, configure RTC/firewall/TURN access, and set the signed webhook URL to `/api/calls/webhook`. The internal server URL can differ from the browser-facing URL. Deploying a public media server is a separate infrastructure step. Transport encryption is provided by WebRTC; this implementation does not claim end-to-end encryption from the media server.

## Lifecycle and reliability

PostgreSQL owns calls, schedules and invitation state. A 15-second server timer claims due work using transactions and row locks. Notification event keys make reminders idempotent across restarts or multiple API instances. Keep an API instance running for reminder delivery; a frontend tab is not required to produce reminders. Overdue schedules become missed after restart.

Only authenticated, authorized users receive a 30-second room-scoped token. Tokens allow microphone, screen video, and screen-audio publication and subscription. Camera and data publishing remain disabled. Server credentials never reach the browser.

Connecting leases are unique per user and tied to the Better Auth session. Signed LiveKit participant events verify actual joins/departures. Before expiration decisions, a reconciliation pass checks authoritative room presence, removes unauthorized or expired-session participants and closes ended rooms. Failed media-server requests do not manufacture departures. Stale connection events cannot change a newer connection. Logout revokes active media access; removing conversation membership is enforced during admission and reconciliation.

Self-hosted token revocation is not instantaneous: short token TTL and join-time eviction/reconciliation constrain replay of old tokens. Media/API failures are surfaced; the UI does not report an audio connection based solely on a database write. No production failover or multi-region topology is configured by this local setup.

## Checks

`npm run test:integration` includes call privacy, scheduling, invitations, reminder deduplication, cancellation, missed history, signed webhooks, single-call constraints and microphone/screen-only token grants. Call integration tests require configured, reachable local LiveKit; they explicitly skip without media configuration. Other suites use the dedicated `_test` database.

`npm run test:voice` performs a real transport smoke test against the local dev API/media server. It creates two disposable test accounts, joins them to an isolated call, publishes generated PCM audio and verifies received non-silent frames plus authoritative joined state. It cleans up its accounts, notifications, room and call. It never opens a microphone or sends anything to real users. It is restricted to a loopback API URL.

Browser checks covered Calls, scheduling, invitee selection, persisted local schedule time, calendar links and a narrow mobile dialog. Physical microphone/headset behavior and cross-network TURN/firewall connectivity still require testing in the production environment.

## Table participants and actions

The Calls table shows participant avatars with accessible name tooltips. Call opens a prefilled call dialog for ended/scheduled calls, or joins an active call; it does not place a repeat call without the dialog's Start action. Message opens the call's existing conversation, starts/opens a direct conversation for one counterpart, or lets the user choose a person for calls without a conversation. No text message is sent automatically.

## Screen sharing

Participants can start sharing from the persistent call bar. The browser asks them to choose a screen, window, or tab; optional shared audio depends on what the browser offers. No capture begins automatically. A neutral shadcn dialog displays available shared screens with participant names. Minimize hides the viewer while sharing continues; View screen reopens it. Stop sharing unpublishes the screen, and leaving disconnects/stops local tracks. The SDK also follows the browser’s native Stop sharing control. Unsupported browsers disable the start action, and permission/cancellation failures leave the voice call intact.

The welcome page includes a watch-only calling demo (scheduled review → connected participants → shared screen), using the same design tokens and controls.

`apps/api/src/calls-screen.integration.ts` verifies delivery of synthetic screen-video frames to a second participant and disappearance on unpublish, using the dedicated test database and a separate temporary LiveKit server without development webhooks. Browser/OS screen picker behavior still needs manual validation; this test never captures a real desktop.

/** Real media smoke test. Creates and removes only its own disposable local accounts/call. */
import { randomUUID } from "node:crypto";
import { strict as assert } from "node:assert";
import {
  Room,
  RoomEvent,
  AudioSource,
  LocalAudioTrack,
  AudioFrame,
  AudioStream,
  TrackPublishOptions,
  TrackSource,
  dispose,
} from "@livekit/rtc-node";
import { pool } from "../packages/db/src/index.js";
const base = process.env.BETTER_AUTH_URL ?? "http://127.0.0.1:3001";
if (!["127.0.0.1", "localhost"].includes(new URL(base).hostname))
  throw Error("Smoke test is restricted to the local development server.");
const origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
const users: { id: string; cookie: string; email: string }[] = [];
const rooms: Room[] = [];
const sources: AudioSource[] = [];
let callId: string | undefined;
async function api(path: string, who?: (typeof users)[number], body?: unknown) {
  const r = await fetch(`${base}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      origin,
      ...(who ? { cookie: who.cookie } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json();
  assert.ok(r.ok, `${path}: ${r.status} ${JSON.stringify(data)}`);
  return { r, data };
}
try {
  for (let i = 0; i < 2; i++) {
    const email = `audio-smoke-${randomUUID()}@example.test`;
    const { r, data } = await api("/api/auth/sign-up/email", undefined, {
      name: `Voice Smoke ${i + 1}`,
      email,
      password: `Test-${randomUUID()}`,
    });
    users.push({
      id: data.user.id,
      email,
      cookie: r.headers
        .getSetCookie()
        .map((v) => v.split(";")[0])
        .join("; "),
    });
  }
  callId = (
    await api("/api/calls", users[0], {
      clientId: randomUUID(),
      title: "Disposable audio transport test",
      userIds: [users[1].id],
    })
  ).data.id;
  for (const user of users) {
    const token = (
      await api(`/api/calls/${callId}/join`, user, {
        connectionId: randomUUID(),
      })
    ).data;
    const room = new Room();
    rooms.push(room);
    await room.connect(token.url, token.token, { autoSubscribe: true });
  }
  let frames = 0,
    nonSilent = 0;
  let resolveAudio: () => void;
  const audioReceived = new Promise<void>(
    (resolve) => (resolveAudio = resolve),
  );
  rooms[1].on(RoomEvent.TrackSubscribed, (track) => {
    void (async () => {
      const stream = new AudioStream(track);
      const reader = stream.getReader();
      try {
        while (frames < 5) {
          const { value, done } = await reader.read();
          if (done) break;
          frames++;
          if (value.data.some((sample) => Math.abs(sample) > 5)) nonSilent++;
          if (nonSilent >= 3) {
            resolveAudio();
            break;
          }
        }
      } finally {
        await reader.cancel();
      }
    })();
  });
  const source = new AudioSource(48000, 1);
  sources.push(source);
  const track = LocalAudioTrack.createAudioTrack("synthetic-test-tone", source);
  const options = new TrackPublishOptions();
  options.source = TrackSource.SOURCE_MICROPHONE;
  await rooms[0].localParticipant!.publishTrack(track, options);
  for (let n = 0; n < 100; n++) {
    const data = new Int16Array(480);
    for (let i = 0; i < 480; i++)
      data[i] = Math.round(
        Math.sin((2 * Math.PI * 440 * (n * 480 + i)) / 48000) * 4000,
      );
    await source.captureFrame(new AudioFrame(data, 48000, 1, 480));
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    audioReceived,
    new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(Error("No synthetic audio received within 10 seconds.")),
        10000,
      );
    }),
  ]);
  clearTimeout(timer);
  const state = (await api("/api/calls", users[0])).data.items.find(
    (c: { id: string }) => c.id === callId,
  );
  assert.equal(
    state.participants.filter((p: { state: string }) => p.state === "joined")
      .length,
    2,
  );
  console.log(
    JSON.stringify({
      result: "passed",
      connectedParticipants: 2,
      receivedAudioFrames: frames,
      nonSilentFrames: nonSilent,
    }),
  );
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  for (const room of rooms) await room.disconnect().catch(() => {});
  for (const source of sources) await source.close().catch(() => {});
  if (callId && users[0])
    await api(`/api/calls/${callId}/end`, users[0], {}).catch(() => {});
  if (callId) {
    await pool.query(
      "DELETE FROM notification_events WHERE resource_type='call' AND resource_id=$1",
      [callId],
    );
    await pool.query("DELETE FROM calls WHERE id=$1 AND title=$2", [
      callId,
      "Disposable audio transport test",
    ]);
  }
  for (const u of users)
    await pool.query('DELETE FROM "user" WHERE id=$1 AND email=$2', [
      u.id,
      u.email,
    ]);
  await pool.end();
  await dispose();
}

import {
  LocalVideoTrack,
  Room,
  RoomEvent,
  TrackPublishOptions,
  TrackSource,
  VideoBufferType,
  VideoFrame,
  VideoSource,
  VideoStream,
  dispose,
} from "@livekit/rtc-node";
import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
  throw new Error("Dedicated test database required");
process.env.DATABASE_URL = url;
const { pool } = await import("@teamspace/db");
const { createApp } = await import("./app.js");
test(
  "Screen video is delivered to another call participant and stops on unpublish",
  { timeout: 30000 },
  async () => {
    // Separate media server: development webhooks point at the non-test API.
    const directory = await mkdtemp(join(tmpdir(), "orbital-screen-test-"));
    const config = join(directory, "livekit.yaml");
    await writeFile(
      config,
      `port: 7890\nbind_addresses: [127.0.0.1]\nrtc:\n  node_ip: 127.0.0.1\n  use_external_ip: false\n  tcp_port: 7891\n  port_range_start: 50200\n  port_range_end: 50300\nkeys:\n  ${JSON.stringify(process.env.LIVEKIT_API_KEY)}: ${JSON.stringify(process.env.LIVEKIT_API_SECRET)}\n`,
      { mode: 0o600 },
    );
    const media = spawn("livekit-server", ["--config", config], {
      stdio: "ignore",
    });
    let spawnError: Error | undefined;
    media.on("error", (error) => {
      spawnError = error;
    });
    process.env.LIVEKIT_URL = "ws://127.0.0.1:7890";
    process.env.LIVEKIT_INTERNAL_URL = "http://127.0.0.1:7890";
    const app = await createApp({ allowTestSignup: true });
    const users: { id: string; cookie: string }[] = [];
    const rooms: Room[] = [];
    let callId: string | undefined;
    let source: VideoSource | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const origin = process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173";
    const request = async (
      path: string,
      person: (typeof users)[number] | undefined,
      body: object,
    ) => {
      const r = await app.inject({
        method: "POST",
        url: path,
        headers: { origin, ...(person ? { cookie: person.cookie } : {}) },
        payload: body,
      });
      assert.equal(r.statusCode, 200, r.body);
      return r;
    };
    try {
      let ready = false;
      for (let attempt = 0; attempt < 40; attempt++) {
        if (spawnError) throw spawnError;
        try {
          await fetch("http://127.0.0.1:7890");
          ready = true;
          break;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
      assert.ok(ready, "Isolated media server did not start");
      for (let i = 0; i < 2; i++) {
        const r = await request("/api/auth/sign-up/email", undefined, {
          name: `Screen Test ${i}`,
          email: `screen-${randomUUID()}@example.test`,
          password: `Test-${randomUUID()}`,
        });
        const cookies = r.headers["set-cookie"];
        users.push({
          id: r.json().user.id,
          cookie: (Array.isArray(cookies) ? cookies : [cookies])
            .filter(Boolean)
            .map((v) => String(v).split(";")[0])
            .join("; "),
        });
      }
      callId = (
        await request("/api/calls", users[0], {
          title: "Disposable screen transport test",
          clientId: randomUUID(),
          userIds: [users[1].id],
        })
      ).json().id;
      for (const user of users) {
        const joined = (
          await request(`/api/calls/${callId}/join`, user, {
            connectionId: randomUUID(),
          })
        ).json();
        const room = new Room();
        rooms.push(room);

        await room.connect(joined.url, joined.token, {
          autoSubscribe: true,
          dynacast: false,
        });
      }
      let resolveFrame: () => void = () => {};
      const received = new Promise<void>((resolve) => (resolveFrame = resolve));
      let resolveStopped: () => void = () => {};
      const stopped = new Promise<void>(
        (resolve) => (resolveStopped = resolve),
      );
      let frames = 0;
      rooms[1].on(RoomEvent.TrackSubscribed, (track, publication) => {
        if (publication.source !== TrackSource.SOURCE_SCREENSHARE) return;
        void (async () => {
          const reader = new VideoStream(track).getReader();
          try {
            const result = await reader.read();
            if (!result.done) {
              assert.equal(result.value.frame.width, 320);
              frames++;
              resolveFrame();
            }
          } finally {
            await reader.cancel();
          }
        })();
      });
      rooms[1].on(RoomEvent.TrackUnpublished, (publication) => {
        if (publication.source === TrackSource.SOURCE_SCREENSHARE)
          resolveStopped();
      });
      source = new VideoSource(320, 180);
      const track = LocalVideoTrack.createVideoTrack(
        "synthetic-screen",
        source,
      );
      const options = new TrackPublishOptions();
      options.source = TrackSource.SOURCE_SCREENSHARE;
      const published = await rooms[0].localParticipant!.publishTrack(
        track,
        options,
      );
      const pixels = new Uint8Array(320 * 180 * 4);
      for (let i = 0; i < pixels.length; i += 4) {
        pixels[i] = 80;
        pixels[i + 1] = 120;
        pixels[i + 2] = 160;
        pixels[i + 3] = 255;
      }
      const frame = new VideoFrame(pixels, 320, 180, VideoBufferType.RGBA);
      timer = setInterval(() => source!.captureFrame(frame), 100);
      await Promise.race([
        received,
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error("No screen video received")),
            10000,
          ).unref(),
        ),
      ]);
      assert.ok(frames > 0);
      clearInterval(timer);
      assert.ok(published.sid);
      await rooms[0].localParticipant!.unpublishTrack(published.sid, true);
      await Promise.race([
        stopped,
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error("Screen remained published")),
            5000,
          ).unref(),
        ),
      ]);
    } finally {
      clearInterval(timer);
      for (const room of rooms) await room.disconnect().catch(() => {});
      await source?.close();
      if (callId) {
        await pool.query(
          "DELETE FROM notification_events WHERE resource_type='call' AND resource_id=$1",
          [callId],
        );
        await pool.query("DELETE FROM calls WHERE id=$1", [callId]);
      }
      for (const user of users)
        await pool.query('DELETE FROM "user" WHERE id=$1', [user.id]);
      await app.close();
      await pool.end();
      await dispose();
      media.kill("SIGTERM");
      await rm(directory, { recursive: true, force: true });
    }
  },
);

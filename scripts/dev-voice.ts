import { mkdir, writeFile, chmod } from "node:fs/promises";
import { spawn } from "node:child_process";
const { LIVEKIT_API_KEY: apiKey, LIVEKIT_API_SECRET: secret } = process.env;
if (!apiKey || !secret || secret.length < 32)
  throw Error(
    "Set LIVEKIT_API_KEY and a random LIVEKIT_API_SECRET of at least 32 characters in .env.",
  );
if (process.env.LIVEKIT_URL !== "ws://127.0.0.1:7880")
  throw Error(
    "dev:voice is only for local loopback transport. Use your hosted deployment for other LIVEKIT_URL values.",
  );
await mkdir(".local", { recursive: true });
const config = `port: 7880\nbind_addresses: [127.0.0.1]\nrtc:\n  node_ip: 127.0.0.1\n  use_external_ip: false\n  tcp_port: 7881\n  port_range_start: 50000\n  port_range_end: 50100\nkeys:\n  ${JSON.stringify(apiKey)}: ${JSON.stringify(secret)}\nwebhook:\n  api_key: ${JSON.stringify(apiKey)}\n  urls: [http://127.0.0.1:3001/api/calls/webhook]\n`;
await writeFile(".local/livekit.yaml", config, { mode: 0o600 });
await chmod(".local/livekit.yaml", 0o600);
const child = spawn("livekit-server", ["--config", ".local/livekit.yaml"], {
  stdio: "inherit",
});
child.on("error", () => {
  console.error(
    "Install the official media server first: brew install livekit",
  );
  process.exitCode = 1;
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => child.kill(signal));
child.on("exit", (code) => {
  process.exitCode = code ?? 0;
});

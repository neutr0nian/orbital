import { pool } from "@teamspace/db";
import { createApp } from "./app.js";
const app = await createApp();
await app.listen({
  port: Number(process.env.API_PORT ?? 3001),
  host: "127.0.0.1",
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    void app
      .close()
      .then(() => pool.end())
      .then(() => process.exit(0));
  });

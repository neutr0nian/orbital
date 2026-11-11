import { Server } from "@hocuspocus/server";
// Fail closed until document authorization and persistence are implemented.
const server = new Server({
  port: Number(process.env.COLLAB_PORT ?? 1234),
  address: "127.0.0.1",
  async onAuthenticate() {
    throw new Error("Collaborative access is not enabled yet.");
  },
});
await server.listen();
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    void server.destroy().then(() => process.exit(0));
  });

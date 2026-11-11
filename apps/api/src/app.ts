import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import { fromNodeHeaders } from "better-auth/node";
import Fastify from "fastify";
import {
  AccessError,
  accessRoutes,
  accessState,
  assertGuestAccess,
  consumeGuestQuota,
} from "./access.js";
import { createAssistantService } from "./agent/assistant-service.js";
import { operatorState } from "./agent/operator.js";
import { assistantPolicyRoutes } from "./agent/policy-routes.js";
import { agentRoutes } from "./agent/routes.js";
import { auth } from "./auth.js";
import { createCallsService } from "./calls.js";
import { chatRoutes } from "./chat.js";
import { contentImageRoutes } from "./content-images.js";
import { homeRoutes } from "./home.js";
import { createNotificationsService } from "./notifications.js";
import { createPagesService } from "./pages.js";
import { sprintRoutes } from "./sprints.js";
import { ticketContentRoutes } from "./ticket-content.js";
import { widgetRoutes } from "./widgets.js";
export async function createApp(
  options: {
    allowTestSignup?: boolean;
    agentModel?: import("./agent/model.js").AgentModel;
    assistantScopeModel?: import("./agent/model.js").AgentModel;
    assistantModel?: import("./agent/model.js").AgentModel;
  } = {},
) {
  const app = Fastify({ logger: true, bodyLimit: 1024 * 1024 });
  app.addHook("preHandler", async (request, reply) => {
    const path = request.url.split("?")[0];
    reply.header("Cache-Control", "no-store");
    if (
      path === "/api/auth/sign-up/email" &&
      !(
        options.allowTestSignup &&
        new URL(process.env.DATABASE_URL!).pathname.endsWith("_test")
      )
    )
      return reply.code(403).send({
        error: "Orbital is invite-only. Join the waitlist for access.",
      });
    if (
      !path.startsWith("/api/") ||
      path === "/api/waitlist" ||
      path === "/api/health"
    )
      return;
    if (path.startsWith("/api/auth/")) {
      if (
        ![
          "/api/auth/sign-in/email",
          "/api/auth/sign-out",
          "/api/auth/get-session",
          ...(options.allowTestSignup &&
          new URL(process.env.DATABASE_URL!).pathname.endsWith("_test")
            ? ["/api/auth/sign-up/email"]
            : []),
        ].includes(path)
      )
        return reply.code(403).send({
          error: "Use account settings to manage your profile and password.",
        });
      return;
    }
    const current = await auth.api.getSession({
      headers: fromNodeHeaders(request.headers),
    });
    if (!current) return;
    try {
      const policyOnly =
        path.startsWith("/api/access") ||
        path === "/api/settings" ||
        path === "/api/feedback";
      if (!policyOnly) await assertGuestAccess(current.user.id);
      if (
        request.method !== "GET" &&
        !["/api/auth/sign-in/email", "/api/auth/sign-out"].includes(path) &&
        request.headers.origin !==
          (process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173")
      )
        return reply.code(403).send({ error: "Origin not allowed." });
      const startsOrbWork =
        request.method === "POST" &&
        (path === "/api/agent/runs" ||
          path.endsWith("/approve") ||
          (path.startsWith("/api/assistant/") &&
            (path.endsWith("/messages") ||
              (path.includes("/actions/") &&
                (request.body as { approve?: boolean })?.approve))));
      if (startsOrbWork && !(await operatorState()).enabled)
        return reply
          .code(503)
          .send({ error: "Orb is temporarily paused. Please try later." });
      if (request.method === "POST" && path === "/api/pages")
        await consumeGuestQuota(current.user.id, "pages");
      if (request.method === "POST" && path === "/api/assistant/sessions")
        await consumeGuestQuota(current.user.id, "orbChats");
      if (request.method === "POST" && path === "/api/agent/runs")
        await consumeGuestQuota(current.user.id, "orbMessages");
      const access = await accessState(current.user.id);
      if (access.kind === "guest") {
        if (request.method === "POST" && path === "/api/chat/teams")
          return reply
            .code(403)
            .send({ error: "Your prepared Team is available in Home." });
        if (
          (request.method === "DELETE" &&
            /^\/api\/(pages|sprints|chat\/teams)(\/|$)/.test(path)) ||
          (request.method === "POST" &&
            /^\/api\/sprints\/teams\/[^/]+\/tickets\/bulk$/.test(path) &&
            (request.body as { operation?: string })?.operation === "delete")
        )
          return reply.code(403).send({
            error:
              "Deletion is restricted during the beta. Contact your host for help.",
          });
        if (path.startsWith("/api/calls") && !access.features.calls)
          return reply
            .code(403)
            .send({ error: "Ask your host to prepare your call playground." });
      }
    } catch (error) {
      if (error instanceof AccessError)
        return reply.code(error.statusCode).send({ error: error.message });
      throw error;
    }
  });
  await app.register(accessRoutes);
  await app.register(assistantPolicyRoutes);
  await app.register(cors, {
    origin: process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173",
    credentials: true,
  });
  await app.register(websocket);
  const pages = createPagesService();
  const notifications = createNotificationsService();
  const assistant = createAssistantService(
    pages.agentSnapshot,
    options.assistantModel,
    options.assistantScopeModel,
  );
  const calls = createCallsService(notifications.publish);
  app.get("/api/health", async () => ({
    status: "ok",
    service: "teamspace-api",
  }));
  app.route({
    method: ["GET", "POST"],
    url: "/api/auth/*",
    async handler(request, reply) {
      const url = new URL(
        request.url,
        process.env.BETTER_AUTH_URL ?? "http://127.0.0.1:3001",
      );
      // Only the server can supply the address used for rate limiting.
      // Fastify trustProxy remains off; do not trust client-forwarded IP headers.
      const headers = fromNodeHeaders(request.headers);
      headers.set("x-teamspace-client-ip", request.ip);
      const signingOut =
        request.url.split("?")[0] === "/api/auth/sign-out"
          ? await auth.api.getSession({ headers })
          : null;
      const response = await auth.handler(
        new Request(url, {
          method: request.method,
          headers,
          ...(request.body ? { body: JSON.stringify(request.body) } : {}),
        }),
      );
      if (signingOut && response.ok) {
        pages.revokeSession(signingOut.session.id);
        notifications.revokeSession(signingOut.session.id);
        await calls.revokeSession(signingOut.session.id, signingOut.user.id);
      }
      reply.status(response.status);
      response.headers.forEach((value, key) => {
        if (key !== "set-cookie") reply.header(key, value);
      });
      const cookies = response.headers.getSetCookie();
      if (cookies.length) reply.header("set-cookie", cookies);
      return reply.send(await response.text());
    },
  });
  app.get("/api/me", async (request, reply) => {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(request.headers),
    });
    if (!session) return reply.code(401).send({ error: "Unauthorized" });
    return { user: session.user };
  });
  // Authenticated connectivity endpoint only; room delivery is not implemented yet.
  app.get("/api/realtime", { websocket: true }, (socket, request) => {
    socket.on("error", (error) => request.log.warn(error));
    if (
      request.headers.origin &&
      request.headers.origin !==
        (process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173")
    ) {
      socket.close(1008, "Origin not allowed");
      return;
    }
    void auth.api
      .getSession({ headers: fromNodeHeaders(request.headers) })
      .then((session) => {
        if (!session) return socket.close(1008, "Unauthorized");
        socket.send(
          JSON.stringify({ type: "connected", userId: session.user.id }),
        );
      })
      .catch(() => socket.close(1011, "Session lookup failed"));
  });
  await app.register(notifications.routes);
  await app.register(chatRoutes, {
    onMembershipChange: pages.refreshAccess,
    onPublisher: assistant.setPublisher,
    onAgentMention: assistant.mention,
    onNotificationsChange: notifications.publish,
  });
  await app.register(pages.routes);
  await app.register(sprintRoutes);
  await app.register(contentImageRoutes);
  await app.register(ticketContentRoutes);
  await app.register(widgetRoutes);
  await app.register(calls.routes);
  await app.register(homeRoutes);
  await app.register(agentRoutes(pages.agentSnapshot, options.agentModel));
  await app.register(assistant.routes);
  return app;
}

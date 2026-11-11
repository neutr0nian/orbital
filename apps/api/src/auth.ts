import { db } from "@teamspace/db";
import * as schema from "@teamspace/db/schema";
import { defaultAvatar, isOrbitalAvatar } from "@teamspace/shared";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins";
if (
  !process.env.BETTER_AUTH_SECRET ||
  process.env.BETTER_AUTH_SECRET.length < 32
)
  throw new Error("Set BETTER_AUTH_SECRET to at least 32 random characters.");
export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg", schema }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL ?? "http://127.0.0.1:3001",
  trustedOrigins: [process.env.WEB_ORIGIN ?? "http://127.0.0.1:5173"],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: true,
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => ({
          data: {
            ...user,
            image: isOrbitalAvatar(user.image)
              ? user.image
              : defaultAvatar(user.email),
          },
        }),
      },
    },
  },
  rateLimit: { enabled: true },
  advanced: { ipAddress: { ipAddressHeaders: ["x-teamspace-client-ip"] } },
  plugins: [organization()],
});

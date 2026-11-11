export const workspaceRoles = ["owner", "admin", "member", "guest"] as const;
export type WorkspaceRole = (typeof workspaceRoles)[number];
export type Permission =
  "workspace:manage" | "project:create" | "content:write" | "content:read";
const grants: Record<WorkspaceRole, readonly Permission[]> = {
  owner: [
    "workspace:manage",
    "project:create",
    "content:write",
    "content:read",
  ],
  admin: [
    "workspace:manage",
    "project:create",
    "content:write",
    "content:read",
  ],
  member: ["project:create", "content:write", "content:read"],
  guest: ["content:read"],
};
// Resource membership must also be checked by the server.
export function can(role: string, permission: Permission): boolean {
  return role
    .split(",")
    .some(
      (value) => grants[value as WorkspaceRole]?.includes(permission) ?? false,
    );
}
export * from "./sprints.js";

export * from "./chat-content.js";

export * from "./avatars.js";

export * from "./calls.js";

export * from "./agent.js";
export * from "./assistant.js";
export * from "./home.js";

export * from "./access.js";
